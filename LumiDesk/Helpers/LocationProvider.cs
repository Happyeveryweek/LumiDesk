using System.Net.Http;
using System.Text.Json;
using System.Text.Json.Serialization;
using LumiDesk.Services;

namespace LumiDesk.Helpers;

public interface ILocationProvider
{
    Task<(double Latitude, double Longitude)?> GetLocationAsync(CancellationToken cancellationToken = default);
    Task<string?> GetCityByCoordinatesAsync(double latitude, double longitude, CancellationToken cancellationToken = default);
    Task<string?> ResolveCityAsync(CancellationToken cancellationToken = default);
}

public class LocationProvider : ILocationProvider
{
    private readonly ISettingsService _settingsService;
    private readonly HttpClient _httpClient;
    private readonly QWeatherApiClient _apiClient;

    public LocationProvider(ISettingsService settingsService, QWeatherApiClient apiClient)
    {
        _settingsService = settingsService;
        _apiClient = apiClient;
        _httpClient = new HttpClient
        {
            Timeout = TimeSpan.FromSeconds(5)
        };
    }

    public async Task<string?> ResolveCityAsync(CancellationToken cancellationToken = default)
    {
        var autoLocation = _settingsService.GetSetting("AutoLocation", true);
        if (autoLocation)
        {
            var cityByIp = await GetCityByQWeatherIpAsync(cancellationToken);
            if (!string.IsNullOrWhiteSpace(cityByIp))
            {
                return cityByIp;
            }

            var coordinates = await GetLocationAsync(cancellationToken);
            if (coordinates != null)
            {
                var city = await GetCityByCoordinatesAsync(
                    coordinates.Value.Latitude,
                    coordinates.Value.Longitude,
                    cancellationToken);
                if (!string.IsNullOrWhiteSpace(city))
                {
                    return city;
                }
            }
        }

        var savedCity = _settingsService.GetValue("City", "").Trim();
        return string.IsNullOrWhiteSpace(savedCity) ? null : savedCity;
    }

    private async Task<string?> GetCityByQWeatherIpAsync(CancellationToken cancellationToken)
    {
        try
        {
            if (string.IsNullOrEmpty(_apiClient.GetApiKey()))
            {
                return null;
            }

            var response = await _apiClient.GetAsync(
                "/geo/v2/ip",
                string.Empty,
                cancellationToken,
                legacyHost: "geoapi.qweather.com",
                legacyPath: "/v2/ip");
            if (string.IsNullOrWhiteSpace(response))
            {
                return null;
            }

            var result = JsonSerializer.Deserialize<QWeatherGeoResponse>(response);
            if (result?.Code == "200" && result.Locations?.Count > 0)
            {
                return result.Locations[0].Name;
            }
        }
        catch (Exception)
        {
        }

        return null;
    }

    public async Task<(double Latitude, double Longitude)?> GetLocationAsync(CancellationToken cancellationToken = default)
    {
        return await GetLocationByIpAsync(cancellationToken);
    }

    private async Task<(double Latitude, double Longitude)?> GetLocationByIpAsync(CancellationToken cancellationToken)
    {
        try
        {
            var response = await _httpClient.GetStringAsync(
                "https://ipapi.co/json/", cancellationToken);

            var result = JsonSerializer.Deserialize<IpLocationResponse>(response);
            if (result != null && result.Latitude != 0 && result.Longitude != 0)
            {
                return (result.Latitude, result.Longitude);
            }
        }
        catch (Exception)
        {
        }

        return null;
    }

    public async Task<string?> GetCityByCoordinatesAsync(double latitude, double longitude, CancellationToken cancellationToken = default)
    {
        try
        {
            if (string.IsNullOrEmpty(_apiClient.GetApiKey()))
            {
                return null;
            }

            var response = await _apiClient.GetAsync(
                "/geo/v2/city/lookup",
                $"location={longitude:F2},{latitude:F2}",
                cancellationToken,
                legacyHost: "geoapi.qweather.com",
                legacyPath: "/v2/city/lookup");
            if (string.IsNullOrWhiteSpace(response))
            {
                return null;
            }

            var result = JsonSerializer.Deserialize<QWeatherGeoResponse>(response);
            if (result?.Code == "200" && result.Locations?.Count > 0)
            {
                return result.Locations[0].Name;
            }
        }
        catch (Exception)
        {
        }

        return null;
    }

    private class IpLocationResponse
    {
        [JsonPropertyName("latitude")]
        public double Latitude { get; set; }

        [JsonPropertyName("longitude")]
        public double Longitude { get; set; }

        [JsonPropertyName("city")]
        public string? City { get; set; }
    }

    private class QWeatherGeoResponse
    {
        [JsonPropertyName("code")]
        public string? Code { get; set; }

        [JsonPropertyName("location")]
        public List<QWeatherLocation>? Locations { get; set; }
    }

    private class QWeatherLocation
    {
        [JsonPropertyName("name")]
        public string? Name { get; set; }

        [JsonPropertyName("id")]
        public string? Id { get; set; }
    }
}
