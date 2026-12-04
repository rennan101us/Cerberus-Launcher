let listener: (() => void) | undefined;

export const observePreparationDownloads = (callback: () => void) => {
  listener = callback;
};

export const notifyPreparationDownloadsChanged = () => listener?.();
