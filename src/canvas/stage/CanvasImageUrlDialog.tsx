/** The dialog for adding a picture from a web address. */
import { Link2, LoaderCircle, X } from "lucide-react";
import type { CanvasPointerContext } from "./useCanvasPointerHandlers";

export function CanvasImageUrlDialog({ ctx }: { ctx: CanvasPointerContext }) {
  const { imageUrlDialogOpen, imageUrlLoading, setImageUrlDialogOpen, importImageFromUrl, imageUrlDraft, setImageUrlDraft } = ctx;
  return (
    <>
      {imageUrlDialogOpen && (
        <div
          className="image-url-backdrop"
          onPointerDown={(event) => event.stopPropagation()}
          onMouseDown={(event) => {
            if (event.target === event.currentTarget && !imageUrlLoading) {
              setImageUrlDialogOpen(false);
            }
          }}
        >
          <form
            className="image-url-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="image-url-title"
            onKeyDown={(event) => {
              if (event.key === "Escape" && !imageUrlLoading) {
                setImageUrlDialogOpen(false);
              }
            }}
            onSubmit={(event) => void importImageFromUrl(event)}
          >
            <div className="image-url-dialog-heading">
              <div>
                <span className="image-url-overline">IMAGE SOURCE</span>
                <h2 id="image-url-title">Add image from URL</h2>
              </div>
              <button
                className="icon-button small-icon"
                type="button"
                aria-label="Close image URL dialog"
                disabled={imageUrlLoading}
                onClick={() => setImageUrlDialogOpen(false)}
              >
                <X size={15} />
              </button>
            </div>
            <label className="field-label" htmlFor="image-source-url">
              Image URL
            </label>
            <input
              id="image-source-url"
              className="text-field"
              type="url"
              required
              autoFocus
              value={imageUrlDraft}
              placeholder="https://example.com/image.jpg"
              onChange={(event) => setImageUrlDraft(event.currentTarget.value)}
            />
            <p className="field-hint">
              The image is imported into this project; its URL must allow cross-origin access.
              You can resize it after adding.
            </p>
            <div className="image-url-dialog-actions">
              <button
                className="button button-quiet"
                type="button"
                disabled={imageUrlLoading}
                onClick={() => setImageUrlDialogOpen(false)}
              >
                Cancel
              </button>
              <button
                className="button button-primary"
                type="submit"
                disabled={imageUrlLoading || !imageUrlDraft.trim()}
              >
                {imageUrlLoading ? <LoaderCircle className="is-spinning" size={14} /> : <Link2 size={14} />}
                {imageUrlLoading ? "Importing…" : "Import image"}
              </button>
            </div>
          </form>
        </div>
      )}
    </>
  );
}
