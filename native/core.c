#include "core.h"
#include <shellapi.h>
#include <strsafe.h>
#include <wchar.h>

static BOOL release_path(wchar_t *out, size_t size, const wchar_t *tail) {
    wchar_t executable[32768];
    DWORD length = GetModuleFileNameW(NULL, executable, ARRAYSIZE(executable));
    if (!length || length >= ARRAYSIZE(executable)) return FALSE;
    wchar_t *separator = wcsrchr(executable, L'\\');
    if (!separator) return FALSE;
    *separator = 0;
    return SUCCEEDED(StringCchPrintfW(out, size, L"%ls\\..\\%ls", executable, tail));
}

void list_instances(instance_callback callback, void *context) {
    wchar_t pattern[32768];
    WIN32_FIND_DATAW entry;
    if (!release_path(pattern, ARRAYSIZE(pattern), L"LeoLauncher-data\\game\\instances\\*")) return;
    HANDLE search = FindFirstFileW(pattern, &entry);
    if (search == INVALID_HANDLE_VALUE) return;
    do {
        if ((entry.dwFileAttributes & FILE_ATTRIBUTE_DIRECTORY) && entry.cFileName[0] != L'.')
            callback(entry.cFileName, context);
    } while (FindNextFileW(search, &entry));
    FindClose(search);
}

BOOL open_launcher(void) {
    wchar_t file[32768];
    if (!release_path(file, ARRAYSIZE(file), L"LeoLauncher-1.5-win-x64.exe")) return FALSE;
    return (INT_PTR)ShellExecuteW(NULL, L"open", file, NULL, NULL, SW_SHOWNORMAL) > 32;
}

BOOL open_instance(const wchar_t *name) {
    wchar_t relative[1024], folder[32768];
    if (!*name || wcspbrk(name, L"/\\:") || !wcscmp(name,L"..")) return FALSE;
    if (FAILED(StringCchPrintfW(relative, ARRAYSIZE(relative), L"LeoLauncher-data\\game\\instances\\%ls", name))) return FALSE;
    if (!release_path(folder, ARRAYSIZE(folder), relative)) return FALSE;
    return (INT_PTR)ShellExecuteW(NULL, L"open", folder, NULL, NULL, SW_SHOWNORMAL) > 32;
}

void list_content(const wchar_t *instance, BOOL shaders, instance_callback callback, void *context) {
    wchar_t relative[1024], pattern[32768];
    if (!instance || !*instance || instance[0] == L'.' || wcspbrk(instance, L"/\\:")) return;
    if (FAILED(StringCchPrintfW(relative, ARRAYSIZE(relative), L"LeoLauncher-data\\game\\instances\\%ls\\%ls\\%ls", instance,
        shaders ? L"shaderpacks" : L"mods", shaders ? L"*.zip" : L"*.jar"))) return;
    if (!release_path(pattern, ARRAYSIZE(pattern), relative)) return;
    WIN32_FIND_DATAW entry;
    HANDLE search = FindFirstFileW(pattern, &entry);
    if (search == INVALID_HANDLE_VALUE) return;
    do {
        if (!(entry.dwFileAttributes & FILE_ATTRIBUTE_DIRECTORY)) callback(entry.cFileName, context);
    } while (FindNextFileW(search, &entry));
    FindClose(search);
}
