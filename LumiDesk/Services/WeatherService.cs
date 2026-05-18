using System.IO;
using System.Net.Http;
using System.Text.Json;
using System.Text.Json.Serialization;
using LumiDesk.Helpers;
using LumiDesk.Models;

namespace LumiDesk.Services;

public class WeatherService : IWeatherService, IDisposable
{
    private readonly ISettingsService _settingsService;
    private readonly INotificationService _notificationService;
    private readonly ILocationProvider _locationProvider;
    private readonly HttpClient _httpClient;
    private readonly string _cacheFilePath;

    private WeatherInfo? _cachedWeather;
    private DateTime _lastFetchTime;
    private readonly TimeSpan _cacheDuration = TimeSpan.FromMinutes(30);

    public WeatherService(ISettingsService settingsService, INotificationService notificationService, ILocationProvider locationProvider)
    {
        _settingsService = settingsService;
        _notificationService = notificationService;
        _locationProvider = locationProvider;
        _httpClient = new HttpClient
        {
            Timeout = TimeSpan.FromSeconds(10)
        };
        _cacheFilePath = Path.Combine(DirectoryHelper.DataDirectory, "weather_cache.json");
    }

    public async Task<WeatherInfo?> GetWeatherAsync(string city, CancellationToken cancellationToken = default)
    {
        var apiKey = _settingsService.GetValue("WeatherApiKey", "");
        if (string.IsNullOrEmpty(apiKey))
        {
            _notificationService.ShowWarningMessage("请先在设置中配置和风天气 API Key");
            return null;
        }

        try
        {
            var locationId = await GetCityIdAsync(city, apiKey, cancellationToken);
            if (string.IsNullOrEmpty(locationId))
            {
                _notificationService.ShowWarningMessage($"未找到城市: {city}");
                return null;
            }

            var weatherUrl = $"https://devapi.qweather.com/v7/weather/now?location={locationId}&key={apiKey}";
            var weatherResponse = await _httpClient.GetStringAsync(weatherUrl, cancellationToken);
            var weatherResult = JsonSerializer.Deserialize<QWeatherNowResponse>(weatherResponse);

            if (weatherResult?.Code != "200")
            {
                HandleApiError(weatherResult?.Code ?? "unknown", city);
                return await GetCachedWeatherAsync();
            }

            var airUrl = $"https://devapi.qweather.com/v7/air/now?location={locationId}&key={apiKey}";
            var airResponse = await _httpClient.GetStringAsync(airUrl, cancellationToken);
            var airResult = JsonSerializer.Deserialize<QWeatherAirResponse>(airResponse);

            var info = new WeatherInfo
            {
                City = city,
                Temperature = $"{weatherResult.Now?.Temp}°C",
                WeatherDesc = weatherResult.Now?.Text ?? "",
                MaxTemp = "",
                MinTemp = "",
                AirQuality = airResult?.Now?.Aqi ?? "",
                IconUri = GetWeatherIconUri(weatherResult.Now?.Icon ?? ""),
                FetchTime = DateTime.Now,
                IsExpired = false
            };

            _cachedWeather = info;
            _lastFetchTime = DateTime.Now;
            await SaveCacheAsync(info);

            return info;
        }
        catch (HttpRequestException ex)
        {
            _notificationService.ShowWarningMessage($"网络请求失败: {ex.Message}");
            return await GetCachedWeatherAsync();
        }
        catch (TaskCanceledException)
        {
            _notificationService.ShowWarningMessage("天气请求超时");
            return await GetCachedWeatherAsync();
        }
        catch (Exception ex)
        {
            _notificationService.ShowErrorMessage($"获取天气失败: {ex.Message}");
            return await GetCachedWeatherAsync();
        }
    }

    public async Task<WeatherInfo?> GetCachedWeatherAsync()
    {
        if (_cachedWeather != null && DateTime.Now - _lastFetchTime < _cacheDuration)
        {
            return _cachedWeather;
        }

        if (File.Exists(_cacheFilePath))
        {
            try
            {
                var json = await File.ReadAllTextAsync(_cacheFilePath);
                var cached = JsonSerializer.Deserialize<WeatherInfo>(json);
                if (cached != null)
                {
                    cached.IsExpired = DateTime.Now - cached.FetchTime > _cacheDuration;
                    _cachedWeather = cached;
                    _lastFetchTime = cached.FetchTime;
                    return cached;
                }
            }
            catch
            {
            }
        }

        return null;
    }

    public async Task RefreshWeatherAsync(CancellationToken cancellationToken = default)
    {
        var city = _settingsService.GetValue("City", "");
        var autoLocation = _settingsService.GetValue("AutoLocation", "true");

        if (string.IsNullOrEmpty(city) && autoLocation == "true")
        {
            var location = await _locationProvider.GetLocationAsync(cancellationToken);
            if (location != null)
            {
                city = await _locationProvider.GetCityByCoordinatesAsync(
                    location.Value.Latitude, location.Value.Longitude, cancellationToken);
            }
        }

        if (!string.IsNullOrEmpty(city))
        {
            await GetWeatherAsync(city, cancellationToken);
        }
    }

    public Task SetCityAsync(string city)
    {
        _settingsService.SetValue("City", city);
        _cachedWeather = null;
        if (File.Exists(_cacheFilePath))
        {
            File.Delete(_cacheFilePath);
        }
        return Task.CompletedTask;
    }

    public async Task<bool> ValidateApiKeyAsync(string apiKey)
    {
        if (string.IsNullOrEmpty(apiKey))
            return false;

        try
        {
            var url = $"https://devapi.qweather.com/v7/weather/now?location=101010100&key={apiKey}";
            var response = await _httpClient.GetStringAsync(url);
            var result = JsonSerializer.Deserialize<QWeatherNowResponse>(response);
            return result?.Code == "200";
        }
        catch
        {
            return false;
        }
    }

    private async Task<string?> GetCityIdAsync(string city, string apiKey, CancellationToken cancellationToken)
    {
        try
        {
            var url = $"https://geoapi.qweather.com/v2/city/lookup?location={Uri.EscapeDataString(city)}&key={apiKey}";
            var response = await _httpClient.GetStringAsync(url, cancellationToken);
            var result = JsonSerializer.Deserialize<QWeatherGeoResponse>(response);

            if (result?.Code == "200" && result.Locations?.Count > 0)
            {
                return result.Locations[0].Id;
            }
        }
        catch
        {
        }

        return null;
    }

    private void HandleApiError(string code, string city)
    {
        var message = code switch
        {
            "400" => "请求错误",
            "401" => "API Key 无效或已过期",
            "402" => "超过访问次数限制",
            "403" => "无访问权限",
            "404" => $"未找到城市: {city}",
            "429" => "请求过于频繁，请稍后再试",
            "500" => "服务器内部错误",
            _ => $"API 错误: {code}"
        };
        _notificationService.ShowWarningMessage(message);
    }

    private string GetWeatherIconUri(string iconCode)
    {
        if (string.IsNullOrEmpty(iconCode))
            return "";

        return $"https://a.hecdn.net/img/common/icon/202106d/{iconCode}.png";
    }

    private async Task SaveCacheAsync(WeatherInfo info)
    {
        try
        {
            var json = JsonSerializer.Serialize(info);
            await File.WriteAllTextAsync(_cacheFilePath, json);
        }
        catch
        {
        }
    }

    public void Dispose()
    {
        _httpClient.Dispose();
    }

    private class QWeatherNowResponse
    {
        [JsonPropertyName("code")]
        public string? Code { get; set; }

        [JsonPropertyName("now")]
        public QWeatherNow? Now { get; set; }
    }

    private class QWeatherNow
    {
        [JsonPropertyName("temp")]
        public string? Temp { get; set; }

        [JsonPropertyName("text")]
        public string? Text { get; set; }

        [JsonPropertyName("icon")]
        public string? Icon { get; set; }
    }

    private class QWeatherAirResponse
    {
        [JsonPropertyName("code")]
        public string? Code { get; set; }

        [JsonPropertyName("now")]
        public QWeatherAirNow? Now { get; set; }
    }

    private class QWeatherAirNow
    {
        [JsonPropertyName("aqi")]
        public string? Aqi { get; set; }
    }

    private class QWeatherGeoResponse
    {
        [JsonPropertyName("code")]
        public string? Code { get; set; }

        [JsonPropertyName("location")]
        public List<QWeatherGeoLocation>? Locations { get; set; }
    }

    private class QWeatherGeoLocation
    {
        [JsonPropertyName("id")]
        public string? Id { get; set; }

        [JsonPropertyName("name")]
        public string? Name { get; set; }
    }
}
