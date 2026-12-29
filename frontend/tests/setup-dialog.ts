/** jsdom has no dialogs. This opens and closes them, but doesn't block the page. */
export function supportDialogs() {
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
    if (this.isConnected) this.dispatchEvent(new Event("close"));
  };
}
