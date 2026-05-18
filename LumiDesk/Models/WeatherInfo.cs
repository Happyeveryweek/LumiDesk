namespace LumiDesk.Models;

public class WeatherInfo
{
    public string City { get; set; } = string.Empty;
    public string Temperature { get; set; } = string.Empty;     // 当前温度，如 "25°C"
    public string WeatherDesc { get; set; } = string.Empty;     // 天气描述，如 "晴"
    public string AirQuality { get; set; } = string.Empty;      // 空气质量指数
    public string MaxTemp { get; set; } = string.Empty;         // 最高温
    public string MinTemp { get; set; } = string.Empty;         // 最低温
    public string IconUri { get; set; } = string.Empty;         // 天气图标资源 URI 或本地缓存路径
    public DateTime FetchTime { get; set; }
    public bool IsExpired { get; set; }
}
