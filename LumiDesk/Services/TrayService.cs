using System.Drawing;
using System.Windows;
using Hardcodet.Wpf.TaskbarNotification;

namespace LumiDesk.Services;

public class TrayService : ITrayService, IDisposable
{
    private TaskbarIcon? _notifyIcon;
    private readonly INotificationService _notificationService;

    public event Action? TrayIconDoubleClick;
    public event Action? ExitRequested;

    public TrayService(INotificationService notificationService)
    {
        _notificationService = notificationService;
    }

    public void Initialize()
    {
        _notifyIcon = new TaskbarIcon
        {
            ToolTipText = "LumiDesk - 桌面侧边助手",
            Icon = CreateDefaultIcon(),
            Visibility = Visibility.Visible
        };

        _notifyIcon.TrayMouseDoubleClick += (s, e) =>
        {
            TrayIconDoubleClick?.Invoke();
        };

        var contextMenu = new System.Windows.Controls.ContextMenu();

        var showHideItem = new System.Windows.Controls.MenuItem { Header = "显示/隐藏" };
        showHideItem.Click += (s, e) => TrayIconDoubleClick?.Invoke();
        contextMenu.Items.Add(showHideItem);

        var settingsItem = new System.Windows.Controls.MenuItem { Header = "设置" };
        settingsItem.Click += (s, e) => TrayIconDoubleClick?.Invoke();
        contextMenu.Items.Add(settingsItem);

        contextMenu.Items.Add(new System.Windows.Controls.Separator());

        var exitItem = new System.Windows.Controls.MenuItem { Header = "退出" };
        exitItem.Click += (s, e) => ExitRequested?.Invoke();
        contextMenu.Items.Add(exitItem);

        _notifyIcon.ContextMenu = contextMenu;
    }

    public void ShowBalloonTip(string title, string message)
    {
        _notifyIcon?.ShowBalloonTip(title, message, BalloonIcon.Info);
    }

    private Icon CreateDefaultIcon()
    {
        using var bitmap = new Bitmap(32, 32);
        using var graphics = Graphics.FromImage(bitmap);
        graphics.Clear(Color.Transparent);
        using var brush = new SolidBrush(Color.FromArgb(0x6B, 0x9B, 0xD6));
        graphics.FillEllipse(brush, 4, 4, 24, 24);
        var hIcon = bitmap.GetHicon();
        return Icon.FromHandle(hIcon);
    }

    public void Dispose()
    {
        if (_notifyIcon != null)
        {
            _notifyIcon.Visibility = Visibility.Collapsed;
            _notifyIcon.Dispose();
        }
    }
}