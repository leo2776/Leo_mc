#pragma once
#include <windows.h>
#ifdef __cplusplus
extern "C" {
#endif
typedef void (*instance_callback)(const wchar_t *, void *);
void list_instances(instance_callback callback, void *context);
void list_content(const wchar_t *instance, BOOL shaders, instance_callback callback, void *context);
BOOL open_launcher(void);
BOOL open_instance(const wchar_t *name);
#ifdef __cplusplus
}
#endif

