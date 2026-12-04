/*
 * Cerberus UnArc Worker (MIT License)
 * Minimal 32-bit Windows PE worker that loads FreeArc unarc.dll directly
 * without running Inno Setup / ISDone.dll.
 *
 * Build (32-bit Windows, NO LARGE_ADDRESS_AWARE):
 *   zig cc -target x86-windows-gnu -O2 -s -o cerberus-unarc-worker.exe unarc_worker.c
 */
#define WIN32_LEAN_AND_MEAN
#include <windows.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

typedef int (__stdcall *FreeArcCallback)(const char *what, int int1, int int2, const char *str);
typedef int (__cdecl *FreeArcExtractFn)(FreeArcCallback callback, ...);

static HANDLE g_out = INVALID_HANDLE_VALUE;
static DWORD g_last_progress_tick = 0;

static void write_line(const char *msg) {
  if (g_out == INVALID_HANDLE_VALUE || !msg) return;
  DWORD written = 0;
  WriteFile(g_out, msg, (DWORD)strlen(msg), &written, NULL);
  WriteFile(g_out, "\n", 1, &written, NULL);
}

static int __stdcall unarc_callback(const char *what, int int1, int int2, const char *str) {
  if (!what) return 1;
  char buf[1024];

  if (strcmp(what, "filename") == 0 && str && str[0]) {
    snprintf(buf, sizeof(buf), "FILE:%s", str);
    write_line(buf);
  } else if (strcmp(what, "progress") == 0) {
    DWORD now = GetTickCount();
    if (now - g_last_progress_tick >= 250 || int1 == int2) {
      g_last_progress_tick = now;
      snprintf(buf, sizeof(buf), "PROGRESS:%d:%d", int1, int2);
      write_line(buf);
    }
  } else if (strcmp(what, "error") == 0) {
    snprintf(buf, sizeof(buf), "ERROR:%d:%s", int1, str ? str : "");
    write_line(buf);
  }
  return 1;
}

int main(int argc, char **argv) {
  HANDLE orig_stdout = GetStdHandle(STD_OUTPUT_HANDLE);
  if (orig_stdout != INVALID_HANDLE_VALUE && orig_stdout != NULL) {
    DuplicateHandle(
      GetCurrentProcess(),
      orig_stdout,
      GetCurrentProcess(),
      &g_out,
      0,
      FALSE,
      DUPLICATE_SAME_ACCESS
    );
  }
  if (g_out == INVALID_HANDLE_VALUE) {
    g_out = orig_stdout;
  }

  const char *unarc_path = NULL;
  const char *dest_dir = NULL;
  const char *work_dir = NULL;
  const char *cfg_path = NULL;
  const char *archive_path = NULL;

  for (int i = 1; i < argc; i++) {
    if (strcmp(argv[i], "--version") == 0) {
      write_line("cerberus-unarc-worker 1.0.0");
      return 0;
    } else if (strcmp(argv[i], "--unarc") == 0 && i + 1 < argc) {
      unarc_path = argv[++i];
    } else if (strcmp(argv[i], "--dest") == 0 && i + 1 < argc) {
      dest_dir = argv[++i];
    } else if (strcmp(argv[i], "--work") == 0 && i + 1 < argc) {
      work_dir = argv[++i];
    } else if (strcmp(argv[i], "--cfg") == 0 && i + 1 < argc) {
      cfg_path = argv[++i];
    } else if (strcmp(argv[i], "--archive") == 0 && i + 1 < argc) {
      archive_path = argv[++i];
    }
  }

  if (!unarc_path || !dest_dir || !work_dir || !cfg_path || !archive_path) {
    write_line("ERROR:usage: --unarc <dll> --dest <dir> --work <dir> --cfg <arc.ini> --archive <bin>");
    return 2;
  }

  SetErrorMode(SEM_FAILCRITICALERRORS | SEM_NOGPFAULTERRORBOX);

  HMODULE mod = LoadLibraryA(unarc_path);
  if (!mod) {
    char err[256];
    snprintf(err, sizeof(err), "ERROR:LoadLibraryA failed (%lu) for %s", GetLastError(), unarc_path);
    write_line(err);
    return 2;
  }

  FreeArcExtractFn extract_fn = (FreeArcExtractFn)GetProcAddress(mod, "FreeArcExtract");
  if (!extract_fn) {
    write_line("ERROR:FreeArcExtract symbol not found in unarc.dll");
    TerminateProcess(GetCurrentProcess(), 2);
    return 2;
  }

  char dp_arg[MAX_PATH + 8];
  char w_arg[MAX_PATH + 8];
  char cfg_arg[MAX_PATH + 8];
  snprintf(dp_arg, sizeof(dp_arg), "-dp%s", dest_dir);
  snprintf(w_arg, sizeof(w_arg), "-w%s", work_dir);
  snprintf(cfg_arg, sizeof(cfg_arg), "-cfg%s", cfg_path);

  write_line("STATUS:extracting");
  int rc = extract_fn(
    unarc_callback,
    "x",
    "-o+",
    dp_arg,
    w_arg,
    cfg_arg,
    "--",
    archive_path,
    NULL
  );

  char done[128];
  snprintf(done, sizeof(done), "DONE:%d", rc);
  write_line(done);

  /* Terminate immediately to avoid CLS helper / DLL detach deadlocks under Wine */
  TerminateProcess(GetCurrentProcess(), rc == 0 ? 0 : 1);
  return rc == 0 ? 0 : 1;
}
