// Cerberus Standalone: multi-part hoster downloads enabled locally.
export const isMultipartHosterDownloadsEnabled = async () => true;

export const assertMultipartHosterDownloadsEnabled = async () => {
  if (!(await isMultipartHosterDownloadsEnabled())) {
    throw new Error("Multi-part hoster downloads are turned off.");
  }
};
