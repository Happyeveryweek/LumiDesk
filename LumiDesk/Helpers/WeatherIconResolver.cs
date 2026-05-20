using System.IO;
using System.Text.RegularExpressions;
using System.Windows.Media;
using System.Windows.Media.Imaging;

namespace LumiDesk.Helpers;

/// <summary>
/// 解析天气图标：优先 Icons8 彩色 PNG，否则使用本地和风图标字体。
/// </summary>
public static partial class WeatherIconResolver
{
    private static readonly string[] Icons8Folders =
    [
        Path.Combine("icon", "Icons8"),
        Path.Combine("Assets", "Weather", "Icons8")
    ];

    private static readonly string[] QWeatherCssFiles =
    [
        Path.Combine("icon", "QWeather-Icons-1.8.0", "font", "qweather-icons.css"),
        Path.Combine("Assets", "Weather", "qweather-icons.css")
    ];

    private static readonly Lazy<IReadOnlyDictionary<string, char>> GlyphMap = new(LoadGlyphMap);

    private static readonly Dictionary<string, string> Icons8ByCode = BuildIcons8CodeMap();

    private static readonly (string[] Keywords, string File)[] Icons8ByDescription =
    [
        (["雷", "风暴", "电"], "icons8-可能有风暴-100.png"),
        (["暴雪"], "icons8-暴风雪-100.png"),
        (["雪"], "icons8-下雪的晴天-100.png"),
        (["雾", "霾", "沙", "尘"], "icons8-雾天-100.png"),
        (["暴雨", "大雨", "倾盆", "瓢泼"], "icons8-瓢泼大雨-100.png"),
        (["中雨", "大雨"], "icons8-倾盆大雨-100.png"),
        (["小雨", "阵雨"], "icons8-小雨-100.png"),
        (["雨"], "icons8-雨-100.png"),
        (["阴", "多云"], "icons8-云-100.png"),
        (["风"], "icons8-有风的天气-100.png"),
        (["晴"], "icons8-白天晴间多云-100.png"),
    ];

    public static WeatherIconDisplay Resolve(string? iconCode, string? weatherDescription)
    {
        var code = NormalizeIconCode(iconCode, weatherDescription);
        var desc = weatherDescription ?? string.Empty;

        var icons8Path = TryResolveIcons8Path(code, desc);
        if (icons8Path != null)
        {
            var image = LoadBitmap(icons8Path);
            if (image != null)
            {
                return new WeatherIconDisplay
                {
                    UseImage = true,
                    ImageSource = image,
                    Glyph = string.Empty,
                    GlyphForeground = Brushes.Transparent
                };
            }
        }

        var glyph = ResolveQWeatherGlyph(code);
        return new WeatherIconDisplay
        {
            UseImage = false,
            ImageSource = null,
            Glyph = glyph,
            GlyphForeground = GetGlyphBrush(code)
        };
    }

    public static string NormalizeIconCode(string? iconCode, string? weatherDescription)
    {
        if (!string.IsNullOrWhiteSpace(iconCode))
        {
            return iconCode.Trim();
        }

        if (string.IsNullOrWhiteSpace(weatherDescription))
        {
            return "999";
        }

        return weatherDescription switch
        {
            _ when weatherDescription.Contains('晴') && !weatherDescription.Contains('云') => "100",
            _ when weatherDescription.Contains('阴') => "104",
            _ when weatherDescription.Contains('雷') => "302",
            _ when weatherDescription.Contains('雪') => "400",
            _ when weatherDescription.Contains('雨') => "305",
            _ when weatherDescription.Contains('雾') || weatherDescription.Contains('霾') => "501",
            _ when weatherDescription.Contains('云') => "101",
            _ => "999"
        };
    }

    private static string? TryResolveIcons8Path(string code, string weatherDescription)
    {
        if (Icons8ByCode.TryGetValue(code, out var file))
        {
            var path = GetIcons8FilePath(file);
            if (path != null)
            {
                return path;
            }
        }

        if (int.TryParse(code, out var numericCode))
        {
            var ranged = numericCode switch
            {
                >= 150 and <= 153 => "icons8-夜晚晴间多云-100.png",
                >= 300 and <= 304 => "icons8-雨-100.png",
                >= 305 and <= 309 => "icons8-小雨-100.png",
                >= 310 and <= 318 => "icons8-倾盆大雨-100.png",
                350 or 351 or 399 => "icons8-雨-100.png",
                >= 400 and <= 402 => "icons8-下雪的晴天-100.png",
                (>= 403 and <= 410) or 456 or 457 or 499 => "icons8-暴风雪-100.png",
                >= 500 and <= 515 => ResolveFogIcons8File(numericCode),
                _ => null
            };

            if (ranged != null)
            {
                var path = GetIcons8FilePath(ranged);
                if (path != null)
                {
                    return path;
                }
            }
        }

        foreach (var (keywords, icons8File) in Icons8ByDescription)
        {
            if (keywords.Any(keyword => weatherDescription.Contains(keyword, StringComparison.Ordinal)))
            {
                var path = GetIcons8FilePath(icons8File);
                if (path != null)
                {
                    return path;
                }
            }
        }

        return null;
    }

    private static Dictionary<string, string> BuildIcons8CodeMap() => new()
    {
        ["100"] = "icons8-白天晴间多云-100.png",
        ["101"] = "icons8-白天晴间多云-100.png",
        ["102"] = "icons8-白天晴间多云-100.png",
        ["103"] = "icons8-云-100.png",
        ["104"] = "icons8-云-100.png",
        ["150"] = "icons8-夜晚晴间多云-100.png",
        ["151"] = "icons8-夜晚晴间多云-100.png",
        ["152"] = "icons8-夜晚晴间多云-100.png",
        ["153"] = "icons8-夜晚晴间多云-100.png",
        ["302"] = "icons8-可能有风暴-100.png",
        ["303"] = "icons8-可能有风暴-100.png",
        ["304"] = "icons8-可能有风暴-100.png",
        ["311"] = "icons8-阴雨天气-100.png",
        ["312"] = "icons8-阴雨天气-100.png",
        ["313"] = "icons8-多云兼雨-100.png",
        ["900"] = "icons8-天气-100.png",
        ["901"] = "icons8-天气-100.png",
        ["999"] = "icons8-天气-100.png",
    };

    private static string ResolveFogIcons8File(int numericCode)
    {
        return numericCode is >= 502 and <= 515 && numericCode % 2 == 0
            ? "icons8-雾夜-100.png"
            : "icons8-雾天-100.png";
    }

    private static string? GetIcons8FilePath(string fileName)
    {
        var baseDir = AppDomain.CurrentDomain.BaseDirectory;
        foreach (var folder in Icons8Folders)
        {
            var path = Path.Combine(baseDir, folder, fileName);
            if (File.Exists(path))
            {
                return path;
            }
        }

        return null;
    }

    private static BitmapImage? LoadBitmap(string path)
    {
        try
        {
            var image = new BitmapImage();
            image.BeginInit();
            image.UriSource = new Uri(path, UriKind.Absolute);
            image.CacheOption = BitmapCacheOption.OnLoad;
            image.EndInit();
            image.Freeze();
            return image;
        }
        catch
        {
            return null;
        }
    }

    private static string ResolveQWeatherGlyph(string code)
    {
        if (GlyphMap.Value.TryGetValue(code, out var glyph))
        {
            return glyph.ToString();
        }

        if (GlyphMap.Value.TryGetValue("999", out var fallback))
        {
            return fallback.ToString();
        }

        return "\uf12d";
    }

    private static Brush GetGlyphBrush(string code)
    {
        if (!int.TryParse(code, out var numeric))
        {
            return new SolidColorBrush(Color.FromRgb(0x90, 0xA4, 0xAE));
        }

        var color = numeric switch
        {
            100 => Color.FromRgb(0xFF, 0xB3, 0x00),
            >= 101 and <= 104 => Color.FromRgb(0x90, 0xA4, 0xAE),
            >= 150 and <= 153 => Color.FromRgb(0x7E, 0x8C, 0xDB),
            >= 300 and <= 399 => Color.FromRgb(0x42, 0xA5, 0xF5),
            >= 400 and <= 499 => Color.FromRgb(0x81, 0xD4, 0xFA),
            >= 500 and <= 515 => Color.FromRgb(0xB0, 0xBE, 0xC5),
            900 => Color.FromRgb(0xFF, 0x70, 0x43),
            901 => Color.FromRgb(0x4F, 0xC3, 0xF7),
            _ => Color.FromRgb(0x90, 0xA4, 0xAE)
        };

        var brush = new SolidColorBrush(color);
        brush.Freeze();
        return brush;
    }

    private static IReadOnlyDictionary<string, char> LoadGlyphMap()
    {
        var map = new Dictionary<string, char>();
        var baseDir = AppDomain.CurrentDomain.BaseDirectory;
        var cssPath = QWeatherCssFiles
            .Select(file => Path.Combine(baseDir, file))
            .FirstOrDefault(File.Exists);
        if (cssPath == null)
        {
            return map;
        }

        foreach (var line in File.ReadAllLines(cssPath))
        {
            var match = QiGlyphRegex().Match(line);
            if (!match.Success)
            {
                continue;
            }

            var code = match.Groups[1].Value;
            if (code.Contains('-', StringComparison.Ordinal))
            {
                continue;
            }

            var hex = match.Groups[2].Value;
            map[code] = (char)Convert.ToInt32(hex, 16);
        }

        return map;
    }

    [GeneratedRegex(@"\.qi-(\d+)::before\s*\{\s*content:\s*""\\([0-9a-fA-F]+)""")]
    private static partial Regex QiGlyphRegex();
}

public sealed class WeatherIconDisplay
{
    public bool UseImage { get; init; }
    public ImageSource? ImageSource { get; init; }
    public string Glyph { get; init; } = string.Empty;
    public Brush GlyphForeground { get; init; } = Brushes.White;
}
