using System.Net.Http;
using System.Text.Json;
using System.Text.Json.Serialization;
using LumiDesk.Services;

namespace LumiDesk.Helpers;

public interface ILocationProvider
{
    Task<(double Latitude, double Longitude)?> GetLocationAsync(CancellationToken cancellationToken = default);
    Task<string?> GetCityByCoordinatesAsync(double latitude, double longitude, CancellationToken cancellationToken = default);
}

public class LocationProvider : ILocationProvider
{
    private readonly HttpClient _httpClient;
    private readonly ISettingsService _settingsService;
    private readonly INotificationService _notificationService;

    public LocationProvider(ISettingsService settingsService, INotificationService notificationService)
    {
        _settingsService = settingsService;
        _notificationService = notificationService;
        _httpClient = new HttpClient
        {
            Timeout = TimeSpan.FromSeconds(3)
        };
    }

    public async Task<(double Latitude, double Longitude)?> GetLocationAsync(CancellationToken cancellationToken = default)
    {
        var autoLocation = _settingsService.GetValue("AutoLocation", "true");
        if (autoLocation != "true")
        {
            return null;
        }

        try
        {
            var geolocator = new Windows.Devices.Geolocation.Geolocator();
            var accessStatus = await Windows.Devices.Geolocation.Geolocator.RequestAccessAsync();

            if (accessStatus == Windows.Devices.Geolocation.GeolocationAccessStatus.Allowed)
            {
                geolocator.DesiredAccuracy = Windows.Devices.Geolocation.PositionAccuracy.Default;
                var position = await geolocator.GetGeopositionAsync()
                    .AsTask(cancellationToken);

                if (position != null)
                {
                    return (position.Coordinate.Point.Position.Latitude,
                            position.Coordinate.Point.Position.Longitude);
                }
            }
        }
        catch (UnauthorizedAccessException)
        {
        }
        catch (Exception)
        {
        }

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
            var apiKey = _settingsService.GetValue("WeatherApiKey", "");
            if (string.IsNullOrEmpty(apiKey))
            {
                return null;
            }

            var url = $"https://geoapi.qweather.com/v2/city/lookup?location={longitude:F2},{latitude:F2}&key={apiKey}";
            var response = await _httpClient.GetStringAsync(url, cancellationToken);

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
