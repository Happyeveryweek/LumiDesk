using CommunityToolkit.Mvvm.ComponentModel;
using CommunityToolkit.Mvvm.Input;
using LumiDesk;
using LumiDesk.Models;
using LumiDesk.Services;
using System;
using System.Collections.ObjectModel;
using System.Collections.Specialized;
using System.ComponentModel;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Threading.Tasks;
using System.Windows;

namespace LumiDesk.ViewModels;

public partial class MainWindowViewModel : ObservableObject
{
    private readonly INotificationService _notificationService;
    private readonly ISettingsService _settingsService;
    private readonly IWindowService _windowService;
    private readonly IHotkeyService _hotkeyService;
    private readonly ILayoutService _layoutService;
    private readonly IClockService _clockService;
    private readonly INoteService _noteService;
    private readonly ITodoService _todoService;
    private readonly IShortcutService _shortcutService;

    [ObservableProperty]
    private bool _isTopMost = true;

    [ObservableProperty]
    private double _windowOpacity = 0.85;

    [ObservableProperty]
    private double _panelWidth = 360;

    [ObservableProperty]
    private ObservableCollection<WidgetCardViewModel> _widgetCards = new();

    [ObservableProperty]
    private bool _isGlobalUnlocked = false;

    [ObservableProperty]
    private string _clockTimeText = "--:--:--";

    [ObservableProperty]
    private string _clockDateText = "--";

    [ObservableProperty]
    private ObservableCollection<NoteItem> _notes = new();

    [ObservableProperty]
    private ObservableCollection<TodoItem> _todos = new();

    [ObservableProperty]
    private ObservableCollection<ShortcutItem> _shortcuts = new();

    [ObservableProperty]
    private string _newTodoTitle = string.Empty;

    public MainWindowViewModel(
        INotificationService notificationService,
        ISettingsService settingsService,
        IWindowService windowService,
        IHotkeyService hotkeyService,
        ILayoutService layoutService,
        IClockService clockService,
        INoteService noteService,
        ITodoService todoService,
        IShortcutService shortcutService)
    {
        _notificationService = notificationService;
        _settingsService = settingsService;
        _windowService = windowService;
        _hotkeyService = hotkeyService;
        _layoutService = layoutService;
        _clockService = clockService;
        _noteService = noteService;
        _todoService = todoService;
        _shortcutService = shortcutService;

        LoadSettings();
        LoadWidgetLayout();

        _clockService.TimeChanged += ClockService_OnTimeChanged;
        _clockService.Start();
        UpdateClockText();

        _ = LoadNotesAsync();
        _ = LoadTodosAsync();
        _ = LoadShortcutsAsync();
    }

    private void LoadSettings()
    {
        IsTopMost = _settingsService.GetSetting("TopMost", true);
        WindowOpacity = _settingsService.GetSetting("WindowOpacity", 0.85);
        PanelWidth = _settingsService.GetSetting("PanelWidth", 360.0);
    }

    private void LoadWidgetLayout()
    {
        var layout = _layoutService.LoadOrGetDefault();

        var widgets = layout.Select(l => new WidgetCardViewModel(l, _layoutService)).ToList();
        WidgetCards = new ObservableCollection<WidgetCardViewModel>(widgets);

        AttachWidgetCardHandlers();
        UpdateGlobalUnlockState();
    }

    private void AttachWidgetCardHandlers()
    {
        WidgetCards.CollectionChanged -= WidgetCards_OnCollectionChanged;
        WidgetCards.CollectionChanged += WidgetCards_OnCollectionChanged;

        foreach (var card in WidgetCards)
        {
            card.PropertyChanged -= WidgetCard_OnPropertyChanged;
            card.PropertyChanged += WidgetCard_OnPropertyChanged;
        }
    }

    private void WidgetCards_OnCollectionChanged(object? sender, NotifyCollectionChangedEventArgs e)
    {
        if (e.OldItems != null)
        {
            foreach (var item in e.OldItems.OfType<WidgetCardViewModel>())
            {
                item.PropertyChanged -= WidgetCard_OnPropertyChanged;
            }
        }

        if (e.NewItems != null)
        {
            foreach (var item in e.NewItems.OfType<WidgetCardViewModel>())
            {
                item.PropertyChanged -= WidgetCard_OnPropertyChanged;
                item.PropertyChanged += WidgetCard_OnPropertyChanged;
            }
        }

        UpdateGlobalUnlockState();
        SaveWidgetLayout();
    }

    private void WidgetCard_OnPropertyChanged(object? sender, PropertyChangedEventArgs e)
    {
        if (e.PropertyName == nameof(WidgetCardViewModel.IsLocked))
        {
            UpdateGlobalUnlockState();
            SaveWidgetLayout();
        }
    }

    private void UpdateGlobalUnlockState()
    {
        IsGlobalUnlocked = WidgetCards.Any(w => !w.IsLocked);
    }

    private void ClockService_OnTimeChanged()
    {
        UpdateClockText();
    }

    private void UpdateClockText()
    {
        try
        {
            var now = _clockService.CurrentTime;
            ClockTimeText = now.ToString("HH:mm:ss", CultureInfo.InvariantCulture);
            ClockDateText = $"{now:yyyy年M月d日} {ToChineseDayOfWeek(now.DayOfWeek)}";
        }
        catch
        {
            ClockTimeText = "--:--:--";
            ClockDateText = "--";
        }
    }

    private static string ToChineseDayOfWeek(DayOfWeek dayOfWeek)
    {
        return dayOfWeek switch
        {
            DayOfWeek.Monday => "星期一",
            DayOfWeek.Tuesday => "星期二",
            DayOfWeek.Wednesday => "星期三",
            DayOfWeek.Thursday => "星期四",
            DayOfWeek.Friday => "星期五",
            DayOfWeek.Saturday => "星期六",
            DayOfWeek.Sunday => "星期日",
            _ => ""
        };
    }

    public void SaveWidgetLayout()
    {
        var layout = WidgetCards
            .Select((card, index) => new WidgetLayout
            {
                WidgetKey = card.WidgetKey,
                Order = index,
                Height = card.Height,
                IsLocked = card.IsLocked
            })
            .ToList();

        var json = _layoutService.SerializeLayout(layout);
        _layoutService.SaveLayout(json);
    }

    [RelayCommand]
    private void ToggleGlobalLock()
    {
        IsGlobalUnlocked = !IsGlobalUnlocked;

        foreach (var card in WidgetCards)
        {
            card.IsLocked = !IsGlobalUnlocked;
        }

        SaveWidgetLayout();
    }

    [RelayCommand]
    private void OpenSettings()
    {
        var settingsWindow = new SettingsWindow(
            new SettingsViewModel(
                _settingsService,
                _windowService,
                _notificationService,
                _layoutService,
                _hotkeyService,
                this
            )
        );
        settingsWindow.Owner = App.Current.MainWindow;
        settingsWindow.ShowDialog();
    }

    public void TestNotification()
    {
        _notificationService.ShowInfoMessage("测试通知消息");
    }

    public void ApplyWindowSettings()
    {
        LoadSettings();
        _windowService.SetTopMost(IsTopMost);
        _windowService.SetOpacity(WindowOpacity);
        _windowService.SetWidth(PanelWidth);
    }

    [RelayCommand]
    private async Task RefreshNotesAsync()
    {
        await LoadNotesAsync();
    }

    [RelayCommand]
    private void NewNote()
    {
        var window = new NoteEditWindow(new NoteEditViewModel(_noteService));
        window.Owner = App.Current.MainWindow;
        var result = window.ShowDialog();
        if (result == true)
        {
            _ = LoadNotesAsync();
        }
    }

    [RelayCommand]
    private void EditNote(NoteItem? note)
    {
        if (note == null) return;

        var window = new NoteEditWindow(new NoteEditViewModel(_noteService, note));
        window.Owner = App.Current.MainWindow;
        var result = window.ShowDialog();
        if (result == true)
        {
            _ = LoadNotesAsync();
        }
    }

    [RelayCommand]
    private async Task DeleteNoteAsync(NoteItem? note)
    {
        if (note == null) return;

        var confirmed = MessageBox.Show(
            $"确定删除便签「{note.Title}」？",
            "删除确认",
            MessageBoxButton.YesNo,
            MessageBoxImage.Warning) == MessageBoxResult.Yes;

        if (!confirmed) return;

        await _noteService.DeleteNoteAsync(note.Id);
        await LoadNotesAsync();
    }

    private async Task LoadNotesAsync()
    {
        try
        {
            var notes = await _noteService.GetAllNotesAsync();
            Notes = new ObservableCollection<NoteItem>(notes);
        }
        catch
        {
            Notes = new ObservableCollection<NoteItem>();
        }
    }

    [RelayCommand]
    private async Task AddTodoAsync()
    {
        if (string.IsNullOrWhiteSpace(NewTodoTitle)) return;

        var todo = new TodoItem
        {
            Title = NewTodoTitle,
            CreatedAt = DateTime.UtcNow
        };

        await _todoService.CreateTodoAsync(todo);
        NewTodoTitle = string.Empty;
        await LoadTodosAsync();
    }

    [RelayCommand]
    private async Task ToggleTodoAsync(TodoItem? todo)
    {
        if (todo == null) return;
        await _todoService.ToggleCompleteAsync(todo.Id);
        await LoadTodosAsync();
    }

    [RelayCommand]
    private async Task DeleteTodoAsync(TodoItem? todo)
    {
        if (todo == null) return;
        await _todoService.DeleteTodoAsync(todo.Id);
        await LoadTodosAsync();
    }

    [RelayCommand]
    private async Task RefreshTodosAsync()
    {
        await LoadTodosAsync();
    }

    private async Task LoadTodosAsync()
    {
        try
        {
            var todos = await _todoService.GetAllTodosAsync();
            Todos = new ObservableCollection<TodoItem>(todos);
        }
        catch
        {
            Todos = new ObservableCollection<TodoItem>();
        }
    }

    [RelayCommand]
    private async Task LaunchShortcutAsync(ShortcutItem? shortcut)
    {
        if (shortcut == null) return;
        await _shortcutService.LaunchShortcutAsync(shortcut.Id);
    }

    [RelayCommand]
    private async Task DeleteShortcutAsync(ShortcutItem? shortcut)
    {
        if (shortcut == null) return;

        var confirmed = MessageBox.Show(
            $"确定删除快捷方式「{shortcut.Name}」？",
            "删除确认",
            MessageBoxButton.YesNo,
            MessageBoxImage.Warning) == MessageBoxResult.Yes;

        if (!confirmed) return;

        await _shortcutService.DeleteShortcutAsync(shortcut.Id);
        await LoadShortcutsAsync();
    }

    [RelayCommand]
    private void AddShortcut()
    {
        var openFileDialog = new Microsoft.Win32.OpenFileDialog
        {
            Filter = "所有文件 (*.*)|*.*|应用程序 (*.exe)|*.exe",
            Title = "选择要添加的文件或程序"
        };

        if (openFileDialog.ShowDialog() == true)
        {
            var path = openFileDialog.FileName;
            var name = Path.GetFileNameWithoutExtension(path);
            
            var shortcut = new ShortcutItem
            {
                Name = name,
                Path = path,
                Type = path.EndsWith(".exe", StringComparison.OrdinalIgnoreCase) ? ShortcutType.Application : ShortcutType.File,
                SortOrder = Shortcuts.Count
            };

            _ = CreateShortcutAndReloadAsync(shortcut);
        }
    }

    private async Task CreateShortcutAndReloadAsync(ShortcutItem shortcut)
    {
        await _shortcutService.CreateShortcutAsync(shortcut);
        await LoadShortcutsAsync();
    }

    private async Task LoadShortcutsAsync()
    {
        try
        {
            var shortcuts = await _shortcutService.GetAllShortcutsAsync();
            Shortcuts = new ObservableCollection<ShortcutItem>(shortcuts);
        }
        catch
        {
            Shortcuts = new ObservableCollection<ShortcutItem>();
        }
    }
}
