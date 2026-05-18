using System.Windows;
using System.Windows.Threading;
using System.Windows.Media;
using System.Windows.Interop;
using Microsoft.Extensions.DependencyInjection;
using LumiDesk.Services;
using LumiDesk.ViewModels;
using LumiDesk.Helpers;

namespace LumiDesk;

public partial class App : Application
{
    public ServiceProvider Services { get; private set; } = null!;
    private SingleInstanceHelper? _singleInstanceHelper;
    private MainWindow? _mainWindow;
    private TrayService? _trayService;
    private HotkeyService? _hotkeyService;

    public App()
    {
        TryWriteStartupTrace("App.ctor");

#if DEBUG
        RenderOptions.ProcessRenderMode = RenderMode.SoftwareOnly;
#endif

        AppDomain.CurrentDomain.UnhandledException += (_, args) =>
        {
            TryWriteStartupTrace("AppDomain.UnhandledException", args.ExceptionObject as Exception);
            TryShowStartupError(args.ExceptionObject as Exception, "AppDomain.UnhandledException");
        };

        DispatcherUnhandledException += (_, args) =>
        {
            TryWriteStartupTrace("DispatcherUnhandledException", args.Exception);
            TryShowStartupError(args.Exception, "DispatcherUnhandledException");
            args.Handled = true;
        };

        TaskScheduler.UnobservedTaskException += (_, args) =>
        {
            TryWriteStartupTrace("UnobservedTaskException", args.Exception);
            args.SetObserved();
        };

        AppDomain.CurrentDomain.FirstChanceException += (_, args) =>
        {
            if (args.Exception is System.Windows.Markup.XamlParseException)
            {
                TryWriteStartupTrace("FirstChanceException.XamlParseException", args.Exception);
            }
        };
    }

    protected override async void OnStartup(StartupEventArgs e)
    {
        base.OnStartup(e);

        DirectoryHelper.EnsureDirectoriesExist();
        SetupExceptionHandling();

        try
        {
            TryWriteStartupTrace("App.OnStartup.begin");
            var services = new ServiceCollection();
            TryWriteStartupTrace("App.OnStartup.services.created");

            TryWriteStartupTrace("App.OnStartup.ConfigureServices.begin");
            ConfigureServices(services);
            TryWriteStartupTrace("App.OnStartup.ConfigureServices.done");

            TryWriteStartupTrace("App.OnStartup.BuildServiceProvider.begin");
            Services = services.BuildServiceProvider();
            TryWriteStartupTrace("App.OnStartup.BuildServiceProvider.done");

            TryWriteStartupTrace("App.OnStartup.Resolve.NotificationService.begin");
            var notificationService = Services.GetRequiredService<INotificationService>();
            TryWriteStartupTrace("App.OnStartup.Resolve.NotificationService.done");

            TryWriteStartupTrace("App.OnStartup.SingleInstance.begin");
            _singleInstanceHelper = new SingleInstanceHelper(notificationService);

            if (!_singleInstanceHelper.TryAcquire())
            {
                notificationService.ShowInfoMessage("LumiDesk 已在运行，请在右下角托盘中打开（或先退出托盘中的 LumiDesk 再重新启动）。");
                Shutdown();
                return;
            }

            TryWriteStartupTrace("App.OnStartup.SingleInstance.acquired");
            TryWriteStartupTrace("App.OnStartup.Resolve.SettingsService.begin");
            var settingsService = Services.GetRequiredService<ISettingsService>();
            TryWriteStartupTrace("App.OnStartup.Resolve.SettingsService.done");

            await settingsService.InitializeAsync();
            TryWriteStartupTrace("App.OnStartup.Settings.Initialize.begin");
            TryWriteStartupTrace("App.OnStartup.Settings.Initialize.done");

            TryWriteStartupTrace("App.OnStartup.Resolve.MainWindow.begin");
            _mainWindow = Services.GetRequiredService<MainWindow>();
            TryWriteStartupTrace("App.OnStartup.Resolve.MainWindow.done");

            var windowService = Services.GetRequiredService<IWindowService>() as WindowService;
            TryWriteStartupTrace("App.OnStartup.WindowService.SetMainWindow.begin");
            windowService?.SetMainWindow(_mainWindow);
            TryWriteStartupTrace("App.OnStartup.WindowService.SetMainWindow.done");

            TryWriteStartupTrace("App.OnStartup.Resolve.HotkeyService.begin");
            _hotkeyService = Services.GetRequiredService<IHotkeyService>() as HotkeyService;
            TryWriteStartupTrace("App.OnStartup.Resolve.HotkeyService.done");

            TryWriteStartupTrace("App.OnStartup.MainWindow.AttachLoaded.begin");
            _mainWindow.Loaded += (s, args) =>
            {
                try
                {
                    _hotkeyService?.Initialize(_mainWindow);
                    var hotkey = settingsService.GetValue("Hotkey", "Ctrl+Alt+Space");
                    if (!string.IsNullOrEmpty(hotkey))
                    {
                        _hotkeyService?.RegisterHotkey(hotkey, ToggleMainWindow);
                    }

                    ApplyInitialSettings();
                }
                catch (Exception ex)
                {
                    LogException(ex, "MainWindow.Loaded");
                    TryWriteStartupTrace("MainWindow.Loaded.failed", ex);
                }
            };
            TryWriteStartupTrace("App.OnStartup.MainWindow.AttachLoaded.done");

            TryWriteStartupTrace("App.OnStartup.MainWindow.Show.begin");
            try
            {
                _mainWindow.Show();
                TryWriteStartupTrace("App.OnStartup.MainWindow.Show.done");
            }
            catch (Exception ex)
            {
                LogException(ex, "MainWindow.Show");
                TryWriteStartupTrace("App.OnStartup.MainWindow.Show.failed", ex);
                MessageBox.Show(
                    $"主窗口显示失败：{ex.Message}\n启动诊断日志：{System.IO.Path.Combine(System.IO.Path.GetTempPath(), "LumiDesk_startup.log")}",
                    "LumiDesk 启动失败",
                    MessageBoxButton.OK,
                    MessageBoxImage.Error);
                Shutdown(-1);
                return;
            }

            try
            {
                _trayService = Services.GetRequiredService<ITrayService>() as TrayService;
                _trayService?.Initialize();
                if (_trayService != null)
                {
                    _trayService.TrayIconDoubleClick += OnTrayIconDoubleClick;
                    _trayService.ExitRequested += OnExitRequested;
                }
            }
            catch (Exception ex)
            {
                LogException(ex, "TrayService.Initialize");
                TryWriteStartupTrace("TrayService.Initialize.failed", ex);
            }
        }
        catch (Exception ex)
        {
            LogException(ex, "App.OnStartup");
            TryWriteStartupTrace("App.OnStartup.failed", ex);
            MessageBox.Show(
                $"启动失败：{ex.Message}\n请查看：{DirectoryHelper.LogsDirectory}",
                "LumiDesk 启动失败",
                MessageBoxButton.OK,
                MessageBoxImage.Error);
            Shutdown(-1);
        }
    }

    private void ApplyInitialSettings()
    {
        if (_mainWindow == null) return;

        var settingsService = Services.GetRequiredService<ISettingsService>();
        var windowService = Services.GetRequiredService<IWindowService>();
        var viewModel = Services.GetRequiredService<MainWindowViewModel>();

        viewModel.ApplyWindowSettings();
    }

    private void ToggleMainWindow()
    {
        if (_mainWindow == null) return;

        if (_mainWindow.IsVisible)
        {
            _mainWindow.Hide();
        }
        else
        {
            _mainWindow.Show();
            _mainWindow.Activate();
            _mainWindow.Focus();
        }
    }

    private void OnTrayIconDoubleClick()
    {
        ToggleMainWindow();
    }

    private void OnExitRequested()
    {
        _hotkeyService?.UnregisterAll();
        _trayService?.Dispose();
        _singleInstanceHelper?.Release();

        _mainWindow?.Close();
        Shutdown();
    }

    private void SetupExceptionHandling()
    {
        AppDomain.CurrentDomain.UnhandledException += (sender, args) =>
        {
            var exception = args.ExceptionObject as Exception;
            LogException(exception, "AppDomain.UnhandledException");
        };

        DispatcherUnhandledException += (sender, args) =>
        {
            LogException(args.Exception, "DispatcherUnhandledException");
            args.Handled = true;
        };

        TaskScheduler.UnobservedTaskException += (sender, args) =>
        {
            LogException(args.Exception, "UnobservedTaskException");
            args.SetObserved();
        };
    }

    private void LogException(Exception? exception, string source)
    {
        if (exception == null) return;

        try
        {
            var logPath = System.IO.Path.Combine(DirectoryHelper.LogsDirectory, $"error_{DateTime.Now:yyyyMMdd_HHmmss}.log");
            var logContent = $"[{DateTime.Now:yyyy-MM-dd HH:mm:ss}] {source}\n{exception.GetType().Name}: {exception.Message}\n{exception.StackTrace}\n";
            System.IO.File.WriteAllText(logPath, logContent);
        }
        catch
        {
        }
    }

    private static void TryWriteStartupTrace(string message, Exception? exception = null)
    {
        try
        {
            var path = System.IO.Path.Combine(System.IO.Path.GetTempPath(), "LumiDesk_startup.log");
            var content = $"[{DateTime.Now:yyyy-MM-dd HH:mm:ss.fff}] {message}";
            if (exception != null)
            {
                content += $"\n{exception.GetType().FullName}: {exception.Message}\n{exception.StackTrace}";
            }
            content += "\n\n";
            System.IO.File.AppendAllText(path, content);
        }
        catch
        {
        }
    }

    private static void TryShowStartupError(Exception? exception, string source)
    {
        if (exception == null) return;
        try
        {
            MessageBox.Show(
                $"{source}\n{exception.GetType().Name}: {exception.Message}\n\n启动诊断日志：{System.IO.Path.Combine(System.IO.Path.GetTempPath(), "LumiDesk_startup.log")}",
                "LumiDesk 异常",
                MessageBoxButton.OK,
                MessageBoxImage.Error);
        }
        catch
        {
        }
    }

    private void ConfigureServices(IServiceCollection services)
    {
        services.AddSingleton<MainWindow>();
        services.AddSingleton<MainWindowViewModel>();

        services.AddSingleton<ISettingsService, SettingsService>();
        services.AddSingleton<IDatabaseService, DatabaseService>();
        services.AddSingleton<INotificationService, NotificationService>();
        services.AddSingleton<IWindowService, WindowService>();
        services.AddSingleton<ITrayService, TrayService>();
        services.AddSingleton<IHotkeyService, HotkeyService>();
        services.AddSingleton<IStartupService, StartupService>();
        services.AddSingleton<ILayoutService, LayoutService>();
        services.AddSingleton<ILocationProvider, LocationProvider>();
        services.AddSingleton<IWeatherService, WeatherService>();
        services.AddSingleton<IClockService, ClockService>();
        services.AddSingleton<INoteService, NoteService>();
        services.AddSingleton<ITodoService, TodoService>();
        services.AddSingleton<IShortcutService, ShortcutService>();
    }

    protected override void OnExit(ExitEventArgs e)
    {
        _hotkeyService?.Dispose();
        _trayService?.Dispose();
        _singleInstanceHelper?.Dispose();
        Services?.Dispose();
        base.OnExit(e);
    }
}
