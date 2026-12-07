#include "core.h"
#include <MddBootstrap.h>
#undef GetCurrentTime
#include <winrt/Windows.Foundation.Collections.h>
#include <winrt/Microsoft.UI.Xaml.Controls.Primitives.h>
#include <winrt/Microsoft.UI.Xaml.Controls.h>
#include <winrt/Microsoft.UI.Xaml.Media.h>
#include <winrt/Microsoft.UI.h>
#include <winrt/Windows.UI.h>

using namespace winrt;
using namespace Microsoft::UI::Xaml;
using namespace Microsoft::UI::Xaml::Controls;

struct LauncherApp : ApplicationT<LauncherApp> {
    Window window{nullptr};
    StackPanel page{nullptr};
    TextBlock status{nullptr};
    hstring selectedInstance;
    bool acrylic = true;

    static TextBlock Text(hstring const& value, double size = 14) {
        TextBlock text;
        text.Text(value);
        text.FontSize(size);
        text.TextWrapping(TextWrapping::Wrap);
        return text;
    }

    template<class Handler>
    static Button Action(wchar_t const* label, Handler action) {
        Button button;
        button.Content(box_value(label));
        button.Click([action](auto&&, auto&&) { action(); });
        return button;
    }

    void SetBackdrop() {
        try {
            if (acrylic) window.SystemBackdrop(Media::DesktopAcrylicBackdrop());
            else window.SystemBackdrop(Media::MicaBackdrop());
        } catch (hresult_error const&) {
            window.SystemBackdrop(nullptr);
        }
    }

    void OpenLauncher() {
        if (!open_launcher()) status.Text(L"找不到同一份發行資料夾中的 LeoLauncher 1.5。");
    }

    void Show(unsigned index) {
        page.Children().Clear();
        const wchar_t* titles[] = {L"遊玩", L"實例管理", L"模組", L"光影", L"外觀"};
        page.Children().Append(Text(titles[index], 34));
        status = Text(L"");

        if (index == 0) {
            page.Children().Append(Text(L"Minecraft Java Edition", 22));
            page.Children().Append(Text(L"啟動遊戲、下載版本和安裝框架。"));
            page.Children().Append(Action(L"開啟遊戲與下載管理", [this] { OpenLauncher(); }));
        } else if (index < 4) {
            ComboBox picker;
            picker.Header(box_value(L"選擇 Minecraft 實例"));
            picker.MinWidth(260);
            list_instances([](const wchar_t* name, void* box) {
                static_cast<ComboBox*>(box)->Items().Append(box_value(hstring{name}));
            }, &picker);
            ListView files;
            if (index > 1) {
                page.Children().Append(Text(index == 2 ? L"已安裝的 JAR" : L"已安裝的光影 ZIP", 20));
            }
            auto refresh = [this, picker, files, index] {
                auto item = picker.SelectedItem();
                selectedInstance = item ? unbox_value<hstring>(item) : hstring{};
                files.Items().Clear();
                if (item && index > 1) {
                    auto list = files;
                    list_content(selectedInstance.c_str(), index == 3, [](const wchar_t* name, void* box) {
                        static_cast<ListView*>(box)->Items().Append(box_value(hstring{name}));
                    }, &list);
                }
                status.Text(!item ? L"沒有可選的實例" : index > 1 && !files.Items().Size() ? L"此實例沒有已安裝的內容" : L"");
            };
            picker.SelectionChanged([refresh](auto&&, auto&&) { refresh(); });
            page.Children().Append(picker);
            for (uint32_t i = 0; i < picker.Items().Size(); ++i) {
                if (unbox_value<hstring>(picker.Items().GetAt(i)) == selectedInstance) picker.SelectedIndex(i);
            }
            if (picker.SelectedIndex() < 0 && picker.Items().Size()) picker.SelectedIndex(0);
            StackPanel actions;
            actions.Spacing(8);
            actions.Orientation(Orientation::Horizontal);
            actions.Children().Append(Action(L"重新整理", [this,index] { Show(index); }));
            actions.Children().Append(Action(L"開啟實例資料夾", [this] {
                if (selectedInstance.empty() || !open_instance(selectedInstance.c_str())) status.Text(L"無法開啟該實例資料夾。");
            }));
            if (index > 1) actions.Children().Append(Action(L"開啟下載管理", [this] { OpenLauncher(); }));
            page.Children().Append(actions);
            if (index > 1) page.Children().Append(files);
            refresh();
        } else {
            ToggleSwitch material;
            material.Header(box_value(L"視窗材質"));
            material.OnContent(box_value(L"壓克力玻璃"));
            material.OffContent(box_value(L"Mica"));
            material.IsOn(acrylic);
            material.Toggled([this](auto const& sender, auto&&) {
                acrylic = sender.template as<ToggleSwitch>().IsOn();
                SetBackdrop();
            });
            page.Children().Append(material);
        }
        page.Children().Append(status);
    }

    void OnLaunched(LaunchActivatedEventArgs const&) {
        try { InitWindow(); } catch(hresult_error const& error) { MessageBoxW(nullptr,error.message().c_str(),L"WinUI 初始化",MB_OK); }
    }
    void InitWindow() {
        window = Window();
        window.Title(L"LeoLauncher · WinUI 3");
        SetBackdrop();

        Grid shell;
        shell.RequestedTheme(ElementTheme::Dark);
        ColumnDefinition sidebarColumn;
        sidebarColumn.Width(GridLength{218,GridUnitType::Pixel});
        shell.ColumnDefinitions().Append(sidebarColumn);
        ColumnDefinition detailColumn;
        detailColumn.Width(GridLength{1,GridUnitType::Star});
        shell.ColumnDefinitions().Append(detailColumn);
        StackPanel sidebar;
        sidebar.Padding(Thickness{20,24,20,20});
        sidebar.Spacing(12);
        sidebar.Children().Append(Text(L"LeoLauncher",24));
        const wchar_t* labels[] = {L"遊玩",L"實例管理",L"模組",L"光影",L"外觀"};
        for(unsigned i=0;i<5;++i) {
            auto button=Action(labels[i],[this,i]{Show(i);});
            button.HorizontalAlignment(HorizontalAlignment::Stretch);
            button.HorizontalContentAlignment(HorizontalAlignment::Left);
            sidebar.Children().Append(button);
        }
        shell.Children().Append(sidebar);
        page = StackPanel();
        page.Spacing(16);
        page.Padding(Thickness{30, 28, 30, 30});
        Border card;
        card.Margin(Thickness{20, 20, 20, 20});
        card.CornerRadius(CornerRadius{20,20,20,20});
        card.Background(Media::SolidColorBrush(Windows::UI::Color{125,23,31,42}));
        card.BorderBrush(Media::SolidColorBrush(Windows::UI::Color{85,205,224,255}));
        card.BorderThickness(Thickness{1,1,1,1});
        card.Child(page);
        ScrollViewer scroll;
        scroll.Content(card);
        Grid::SetColumn(scroll,1);
        shell.Children().Append(scroll);
        window.Content(shell);
        Show(0);
        window.Activate();
    }
};

int WINAPI wWinMain(HINSTANCE, HINSTANCE, PWSTR, int) {

    try {
        init_apartment(apartment_type::single_threaded);
        check_hresult(MddBootstrapInitialize(0x00020005, nullptr, PACKAGE_VERSION{}));
        Application::Start([](auto&&) { make<LauncherApp>(); });
        MddBootstrapShutdown();
        return 0;
    } catch (hresult_error const& error) {
        MessageBoxW(nullptr, error.message().c_str(), L"LeoLauncher WinUI 3", MB_OK | MB_ICONERROR);
        return 1;
    }
}





