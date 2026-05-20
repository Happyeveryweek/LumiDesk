using LumiDesk.Helpers;
using Xunit;

namespace LumiDesk.Tests;

public class WeatherIconResolverTests
{
    [Theory]
    [InlineData("104", "阴")]
    [InlineData("100", "晴")]
    [InlineData("305", "小雨")]
    public void Resolve_KnownCodes_PrefersIcons8WhenAssetsPresent(string code, string desc)
    {
        var display = WeatherIconResolver.Resolve(code, desc);

        if (HasIcons8Assets())
        {
            Assert.True(display.UseImage);
            Assert.NotNull(display.ImageSource);
            return;
        }

        Assert.False(display.UseImage);
        Assert.False(string.IsNullOrEmpty(display.Glyph));
    }

    [Fact]
    public void Resolve_UnknownCode_FallsBackToQWeatherGlyph()
    {
        var display = WeatherIconResolver.Resolve("888", "未知");

        Assert.False(display.UseImage);
        Assert.False(string.IsNullOrEmpty(display.Glyph));
    }

    [Fact]
    public void NormalizeIconCode_FromDescription_MapsOvercast()
    {
        var code = WeatherIconResolver.NormalizeIconCode(null, "阴");
        Assert.Equal("104", code);
    }

    private static bool HasIcons8Assets()
    {
        var baseDir = AppDomain.CurrentDomain.BaseDirectory;
        var folders = new[]
        {
            Path.Combine(baseDir, "icon", "Icons8"),
            Path.Combine(baseDir, "Assets", "Weather", "Icons8")
        };
        return folders.Any(dir => Directory.Exists(dir) && Directory.GetFiles(dir, "*.png").Length > 0);
    }
}
