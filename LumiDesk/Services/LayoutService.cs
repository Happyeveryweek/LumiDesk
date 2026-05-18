using System.Text.Json;
using LumiDesk.Models;

namespace LumiDesk.Services;

public class LayoutService : ILayoutService
{
    private readonly ISettingsService _settingsService;

    public LayoutService(ISettingsService settingsService)
    {
        _settingsService = settingsService;
    }

    public string GetDefaultLayout()
    {
        var defaultLayout = new List<WidgetLayout>
        {
            new() { WidgetKey = "Clock", Order = 0, Height = 80, IsLocked = true },
            new() { WidgetKey = "Weather", Order = 1, Height = 120, IsLocked = true },
            new() { WidgetKey = "Shortcuts", Order = 2, Height = 100, IsLocked = true },
            new() { WidgetKey = "Todos", Order = 3, Height = 150, IsLocked = true },
            new() { WidgetKey = "Notes", Order = 4, Height = 200, IsLocked = true }
        };
        return JsonSerializer.Serialize(defaultLayout);
    }

    public string SerializeLayout(List<WidgetLayout> layout)
    {
        var options = new JsonSerializerOptions
        {
            WriteIndented = true
        };
        return JsonSerializer.Serialize(layout, options);
    }

    public List<WidgetLayout>? DeserializeLayout(string json)
    {
        if (string.IsNullOrWhiteSpace(json))
        {
            return null;
        }

        try
        {
            var layout = JsonSerializer.Deserialize<List<WidgetLayout>>(json);
            if (layout == null || layout.Count == 0)
            {
                return null;
            }

            if (!IsValidLayout(layout))
            {
                return null;
            }

            return layout.OrderBy(w => w.Order).ToList();
        }
        catch
        {
            return null;
        }
    }

    public void SaveLayout(string layout)
    {
        _settingsService.SetValue("WidgetLayout", layout);
    }

    public string? LoadLayout()
    {
        return _settingsService.GetValue("WidgetLayout", "");
    }

    public void ResetToDefault()
    {
        var defaultLayout = GetDefaultLayout();
        SaveLayout(defaultLayout);
    }

    public List<WidgetLayout> LoadOrGetDefault()
    {
        var layoutJson = LoadLayout();
        var layout = DeserializeLayout(layoutJson ?? "");

        if (layout == null || layout.Count == 0)
        {
            layout = DeserializeLayout(GetDefaultLayout());
        }

        return layout ?? new List<WidgetLayout>();
    }

    private bool IsValidLayout(List<WidgetLayout> layout)
    {
        if (layout == null || layout.Count == 0)
        {
            return false;
        }

        var validWidgetKeys = new HashSet<string> { "Clock", "Weather", "Shortcuts", "Todos", "Notes" };
        var seenKeys = new HashSet<string>();

        foreach (var widget in layout)
        {
            if (string.IsNullOrWhiteSpace(widget.WidgetKey))
            {
                return false;
            }

            if (!validWidgetKeys.Contains(widget.WidgetKey))
            {
                return false;
            }

            if (seenKeys.Contains(widget.WidgetKey))
            {
                return false;
            }

            seenKeys.Add(widget.WidgetKey);

            if (widget.Height < 40 || widget.Height > 800)
            {
                return false;
            }

            if (widget.Order < 0)
            {
                return false;
            }
        }

        return true;
    }
}
