using System.Windows;
using LumiDesk.Helpers;

namespace LumiDesk.Services;

public class WindowService : IWindowService
{
    private MainWindow? _mainWindow;

    public void SetMainWindow(MainWindow mainWindow)
    {
        _mainWindow = mainWindow;
    }

    public void SetTopMost(bool topMost)
    {
        if (_mainWindow == null) return;

        _mainWindow.Topmost = topMost;
    }

    public void ShowWindow()
    {
        if (_mainWindow == null) return;

        _mainWindow.Show();
        _mainWindow.Activate();
        _mainWindow.Focus();
    }

    public void HideWindow()
    {
        if (_mainWindow == null) return;

        _mainWindow.Hide();
    }

    public void SetWidth(double width)
    {
        if (_mainWindow == null) return;

        if (width < 320) width = 320;
        if (width > 520) width = 520;

        _mainWindow.Width = width;
    }

    public void SetOpacity(double opacity)
    {
        if (_mainWindow == null) return;

        if (opacity < 0.6) opacity = 0.6;
        if (opacity > 1.0) opacity = 1.0;

        var windowContainer = _mainWindow.FindName("WindowContainer") as FrameworkElement;
        if (windowContainer != null)
        {
            windowContainer.Opacity = opacity;
        }
    }

    public void SnapToEdge()
    {
        if (_mainWindow == null) return;

        var workArea = SystemParameters.WorkArea;
        var snapThreshold = 20;

        if (_mainWindow.Left < workArea.Left + snapThreshold)
        {
            _mainWindow.Left = workArea.Left;
        }
        else if (_mainWindow.Left + _mainWindow.Width > workArea.Right - snapThreshold)
        {
            _mainWindow.Left = workArea.Right - _mainWindow.Width;
        }

        if (_mainWindow.Top < workArea.Top + snapThreshold)
        {
            _mainWindow.Top = workArea.Top;
        }
        else if (_mainWindow.Top + _mainWindow.Height > workArea.Bottom - snapThreshold)
        {
            _mainWindow.Top = workArea.Bottom - _mainWindow.Height;
        }
    }
}