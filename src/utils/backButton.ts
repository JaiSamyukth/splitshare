// Open dialogs, newest last, so Android's back button closes the top one before leaving the page.
const openDialogs: (() => void)[] = [];

/** Call when a dialog opens. The returned function must run when it closes. */
export function closeOnBack(close: () => void): () => void {
  openDialogs.push(close);
  return () => {
    openDialogs.splice(openDialogs.indexOf(close), 1);
  };
}

/** Closes the newest dialog. False if none is open. */
export function closeTopDialog(): boolean {
  const close = openDialogs.at(-1);
  close?.();
  return close !== undefined;
}
