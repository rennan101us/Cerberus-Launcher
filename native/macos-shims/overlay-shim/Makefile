CC := clang
OUT_DIR := ../../../resources/macos/shims
TARGET := $(OUT_DIR)/overlay_shim.dylib
SRC := cerberus_overlay_shim.m

CFLAGS := -arch arm64 -O2 -fPIC -fobjc-arc -shared \
          -framework Foundation -framework Metal -framework QuartzCore \
          -install_name @rpath/overlay_shim.dylib

.PHONY: all clean

all: $(TARGET)

$(TARGET): $(SRC)
	@mkdir -p $(OUT_DIR)
	$(CC) $(CFLAGS) -o $(TARGET) $(SRC)
	@codesign --force --sign - $(TARGET) 2>/dev/null || true

clean:
	rm -f $(TARGET)
