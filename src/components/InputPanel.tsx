import { useRef, useState, type DragEvent } from "react";

const EXAMPLE = JSON.stringify(
  {
    name: "example",
    dependencies: { express: "4.17.1", lodash: "4.17.20", axios: "0.21.1", next: "14.2.5" },
    devDependencies: { webpack: "4.44.2" },
  },
  null,
  2,
);
const MAX_FILE_BYTES = 20_000_000;

export function InputPanel({ text, error, onText, onScan, onError }: {
  text: string;
  error: string | null;
  onText: (text: string) => void;
  onScan: (text: string) => void;
  onError: (message: string | null) => void;
}) {
  const [dragging, setDragging] = useState(false);
  const hasText = text.trim().length > 0;
  const fileInput = useRef<HTMLInputElement>(null);

  async function openFile(file: File | undefined) {
    if (!file) return;
    if (file.size > MAX_FILE_BYTES) return onError("This file is larger than 20 MB.");
    onScan(await file.text());
  }

  function onDrop(event: DragEvent) {
    event.preventDefault();
    setDragging(false);
    void openFile(event.dataTransfer.files[0]);
  }

  return (
    <form
      className={`panel relative rounded-3xl p-3 shadow-[0_2.5rem_6rem_-2.5rem_rgb(0_0_0/0.75)] transition-shadow duration-300 sm:p-4 ${dragging ? "shadow-[0_0_5rem_-0.5rem_rgb(103_232_176/0.45)]" : ""}`}
      onSubmit={(event) => {
        event.preventDefault();
        if (hasText) onScan(text);
      }}
      onDrop={onDrop}
      onDragOver={(event) => {
        event.preventDefault();
        setDragging(true);
      }}
      onDragLeave={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragging(false);
      }}
    >
      <label htmlFor="manifest" className="block px-2 pt-1 pb-2 font-medium">
        package-lock.json or package.json
      </label>
      <textarea
        id="manifest"
        value={text}
        onChange={(event) => {
          onText(event.target.value);
          onError(null);
        }}
        onKeyDown={(event) => {
          if (event.key === "Enter" && (event.ctrlKey || event.metaKey) && hasText) onScan(text);
        }}
        placeholder={dragging ? "Drop the file here" : "Paste the content here or drop the file"}
        spellCheck={false}
        autoComplete="off"
        aria-invalid={error !== null}
        aria-describedby={error ? "input-error" : undefined}
        className="block h-44 w-full resize-none rounded-2xl bg-ink/60 px-4 py-3.5 font-mono text-sm leading-relaxed placeholder:font-sans placeholder:text-base placeholder:text-soft sm:h-52"
      />
      {error && (
        <p id="input-error" role="alert" className="arrive mt-3 rounded-2xl bg-critical/12 px-4 py-3 text-critical">
          {error}
        </p>
      )}
      <div className="mt-3 flex flex-wrap gap-2.5 sm:mt-4">
        {hasText && <button type="submit" className="action action-main max-sm:flex-1">Scan packages</button>}
        <button
          type="button"
          onClick={() => fileInput.current?.click()}
          className={`action max-sm:flex-1 ${hasText ? "action-quiet" : "action-main"}`}
        >
          Choose file
        </button>
        <button type="button" onClick={() => onScan(EXAMPLE)} className="action action-quiet max-sm:flex-1 sm:ml-auto">
          Try an example
        </button>
        <input
          ref={fileInput}
          type="file"
          accept=".json,application/json"
          hidden
          aria-label="Choose a package-lock.json or package.json"
          onChange={(event) => {
            void openFile(event.target.files?.[0]);
            event.target.value = "";
          }}
        />
      </div>
    </form>
  );
}
