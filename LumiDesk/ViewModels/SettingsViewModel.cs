using System;
using System.Collections.ObjectModel;
using System.Collections.Generic;
using System.Windows;
using CommunityToolkit.Mvvm.ComponentModel;
using CommunityToolkit.Mvvm.Input;
using LumiDesk.Services;

namespace LumiDesk.ViewModels;

public partial class SettingsViewModel : ObservableObject
{
    private readonly ISettingsService _settingsService;
    private readonly IWindowService _windowService;
    private readonly INotificationService _notificationService;
    private readonly ILayoutService _layoutService;
    private readonly IHotkeyService _hotkeyService;
    private readonly MainWindowViewModel _mainWindowViewModel;

    private readonly Dictionary<string, string> _originalSettings = new();

    [ObservableProperty]
    private int _selectedThemeIndex;

    [ObservableProperty]
    private bool _isTopMost;

    [ObservableProperty]
    private double _windowOpacity;

    [ObservableProperty]
    private double _panelWidth;

    [ObservableProperty]
    private bool _autoLocation;

    [ObservableProperty]
    private string _city = string.Empty;

    [ObservableProperty]
    private string _weatherApiKey = string.Empty;

    [ObservableProperty]
    private string _hotkey = string.Empty;

    [ObservableProperty]
    private string _hotkeyDisplay = string.Empty;

    [ObservableProperty]
    private bool _isRecordingHotkey;

    public ObservableCollection<string> ThemeOptions { get; } = new()
    {
        "跟随系统",
        "浅色",
        "深色"
    };

    public SettingsViewModel(
        ISettingsService settingsService,
        IWindowService windowService,
        INotificationService notificationService,
        ILayoutService layoutService,
        IHotkeyService hotkeyService,
        MainWindowViewModel mainWindowViewModel)
    {
        _settingsService = settingsService;
        _windowService = windowService;
        _notificationService = notificationService;
        _layoutService = layoutService;
        _hotkeyService = hotkeyService;
        _mainWindowViewModel = mainWindowViewModel;

        LoadSettings();
    }

    private void LoadSettings()
    {
        var theme = _settingsService.GetValue("Theme", "System");
        SelectedThemeIndex = theme switch
        {
            "System" => 0,
            "Light" => 1,
            "Dark" => 2,
            _ => 0
        };

        IsTopMost = _settingsService.GetSetting("TopMost", true);
        WindowOpacity = _settingsService.GetSetting("WindowOpacity", 0.85);
        PanelWidth = _settingsService.GetSetting("PanelWidth", 360.0);
        AutoLocation = _settingsService.GetSetting("AutoLocation", true);
        City = _settingsService.GetValue("City", "");
        WeatherApiKey = _settingsService.GetValue("WeatherApiKey", "");
        Hotkey = _settingsService.GetValue("Hotkey", "Ctrl+Alt+Space");
        HotkeyDisplay = Hotkey;

        SaveOriginalSettings();
    }

    private void SaveOriginalSettings()
    {
        _originalSettings["Theme"] = SelectedThemeIndex == 0 ? "System" : SelectedThemeIndex == 1 ? "Light" : "Dark";
        _originalSettings["TopMost"] = IsTopMost.ToString();
        _originalSettings["WindowOpacity"] = WindowOpacity.ToString();
        _originalSettings["PanelWidth"] = PanelWidth.ToString();
        _originalSettings["AutoLocation"] = AutoLocation.ToString();
        _originalSettings["City"] = City;
        _originalSettings["WeatherApiKey"] = WeatherApiKey;
        _originalSettings["Hotkey"] = Hotkey;
    }

    [RelayCommand]
    private void Save()
    {
        try
        {
            var theme = SelectedThemeIndex == 0 ? "System" : SelectedThemeIndex == 1 ? "Light" : "Dark";
            _settingsService.SetValue("Theme", theme);
            _settingsService.SetValue("TopMost", IsTopMost.ToString());
            _settingsService.SetValue("WindowOpacity", WindowOpacity.ToString());
            _settingsService.SetValue("PanelWidth", PanelWidth.ToString());
            _settingsService.SetValue("AutoLocation", AutoLocation.ToString());
            _settingsService.SetValue("City", City);
            _settingsService.SetValue("WeatherApiKey", WeatherApiKey);
            _settingsService.SetValue("Hotkey", Hotkey);

            ApplySettings();

            SaveOriginalSettings();

            _notificationService.ShowSuccessMessage("设置已保存");
            RequestClose?.Invoke(this, EventArgs.Empty);
        }
        catch (Exception ex)
        {
            RevertToOriginalSettings();
            _notificationService.ShowErrorMessage($"保存设置失败：{ex.Message}");
        }
    }

    [RelayCommand]
    private void Cancel()
    {
        RevertToOriginalSettings();
        RequestClose?.Invoke(this, EventArgs.Empty);
    }

    [RelayCommand]
    private void ResetToDefaults()
    {
        var result = _notificationService.ShowConfirmDialog("确定要恢复默认设置吗？这将重置所有设置为默认值。", "确认恢复");
        if (!result) return;

        SelectedThemeIndex = 0;
        IsTopMost = true;
        WindowOpacity = 0.85;
        PanelWidth = 360;
        AutoLocation = true;
        City = "";
        WeatherApiKey = "";
        Hotkey = "Ctrl+Alt+Space";
        HotkeyDisplay = Hotkey;

        _notificationService.ShowInfoMessage("已恢复默认设置，点击保存后生效");
    }

    [RelayCommand]
    private void ResetLayout()
    {
        var result = _notificationService.ShowConfirmDialog("确定要恢复默认布局吗？这将重置所有卡片的位置和大小。", "确认恢复");
        if (!result) return;

        try
        {
            _layoutService.ResetToDefault();
            _notificationService.ShowSuccessMessage("布局已重置，重启应用后生效");
        }
        catch (Exception ex)
        {
            _notificationService.ShowErrorMessage($"重置布局失败：{ex.Message}");
        }
    }

    [RelayCommand]
    private void StartRecordHotkey()
    {
        IsRecordingHotkey = true;
        HotkeyDisplay = "请按下新的快捷键...";
    }

    public void RecordHotkey(string hotkeyString)
    {
        if (string.IsNullOrEmpty(hotkeyString))
        {
            HotkeyDisplay = Hotkey;
            IsRecordingHotkey = false;
            return;
        }

        Hotkey = hotkeyString;
        HotkeyDisplay = hotkeyString;
        IsRecordingHotkey = false;
    }

    public void CancelRecordHotkey()
    {
        HotkeyDisplay = Hotkey;
        IsRecordingHotkey = false;
    }

    private void RevertToOriginalSettings()
    {
        if (_originalSettings.TryGetValue("Theme", out var theme))
        {
            SelectedThemeIndex = theme switch
            {
                "System" => 0,
                "Light" => 1,
                "Dark" => 2,
                _ => 0
            };
        }

        if (_originalSettings.TryGetValue("TopMost", out var topMost))
        {
            IsTopMost = bool.Parse(topMost);
        }

        if (_originalSettings.TryGetValue("WindowOpacity", out var opacity))
        {
            WindowOpacity = double.Parse(opacity);
        }

        if (_originalSettings.TryGetValue("PanelWidth", out var width))
        {
            PanelWidth = double.Parse(width);
        }

        if (_originalSettings.TryGetValue("AutoLocation", out var autoLocation))
        {
            AutoLocation = bool.Parse(autoLocation);
        }

        if (_originalSettings.TryGetValue("City", out var city))
        {
            City = city;
        }

        if (_originalSettings.TryGetValue("WeatherApiKey", out var apiKey))
        {
            WeatherApiKey = apiKey;
        }

        if (_originalSettings.TryGetValue("Hotkey", out var hotkey))
        {
            Hotkey = hotkey;
            HotkeyDisplay = hotkey;
        }

        ApplySettings();
    }

    private void ApplySettings()
    {
        _mainWindowViewModel.IsTopMost = IsTopMost;
        _windowService.SetTopMost(IsTopMost);
        _windowService.SetOpacity(WindowOpacity);
        _windowService.SetWidth(PanelWidth);

        if (!string.IsNullOrEmpty(Hotkey) && _originalSettings["Hotkey"] != Hotkey)
        {
            _hotkeyService.UnregisterAll();
            _hotkeyService.RegisterHotkey(Hotkey, () =>
            {
                _windowService.ShowWindow();
            });
        }

        ApplyTheme();
    }

    private void ApplyTheme()
    {
        var theme = SelectedThemeIndex == 0 ? "System" : SelectedThemeIndex == 1 ? "Light" : "Dark";

        if (theme == "System")
        {
            var isDarkTheme = SystemParameters.HighContrast ||
                (System.Windows.SystemParameters.WindowGlassBrush?.ToString()?.Contains("#") == true &&
                 GetCurrentThemeFromWindows() == "Dark");
            theme = isDarkTheme ? "Dark" : "Light";
        }

        var app = System.Windows.Application.Current;
        if (app == null) return;

        var dictionaries = app.Resources.MergedDictionaries;
        dictionaries.Clear();
        dictionaries.Add(new System.Windows.ResourceDictionary { Source = new Uri("Resources/Themes/Shared.xaml", UriKind.Relative) });
        dictionaries.Add(new System.Windows.ResourceDictionary { Source = new Uri($"Resources/Themes/{theme}.xaml", UriKind.Relative) });
    }

    private string GetCurrentThemeFromWindows()
    {
        try
        {
            using var key = Microsoft.Win32.Registry.CurrentUser.OpenSubKey(@"Software\Microsoft\Windows\CurrentVersion\Themes\Personalize");
            var value = key?.GetValue("AppsUseLightTheme");
            return value != null && (int)value == 0 ? "Dark" : "Light";
        }
        catch
        {
            return "Light";
        }
    }

    public event EventHandler? RequestClose;
}
