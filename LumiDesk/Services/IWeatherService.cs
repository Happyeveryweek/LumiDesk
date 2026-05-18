using LumiDesk.Models;

namespace LumiDesk.Services;

public interface IWeatherService
{
    Task<WeatherInfo?> GetWeatherAsync(string city, System.Threading.CancellationToken cancellationToken = default);
    Task<WeatherInfo?> GetCachedWeatherAsync();
    Task RefreshWeatherAsync(System.Threading.CancellationToken cancellationToken = default);
    Task SetCityAsync(string city);
    Task<bool> ValidateApiKeyAsync(string apiKey);
}
