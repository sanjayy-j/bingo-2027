"use client";

import { useEffect, useRef, useState } from "react";
import { MAX_NOTE_LENGTH } from "@/lib/game/card";

const LONGEST_SIDE = 1600;

/** Redraws a photo as a smaller JPEG, which also drops hidden details such as its location. */
async function shrink(file: File): Promise<File> {
  const image = await createImageBitmap(file);
  const scale = Math.min(1, LONGEST_SIDE / Math.max(image.width, image.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(image.width * scale);
  canvas.height = Math.round(image.height * scale);
  const context = canvas.getContext("2d")!;
  context.fillStyle = "#fff";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  image.close();
  const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, "image/jpeg", 0.82));
  if (!blob) throw new Error("Could not redraw the photo");
  return new File([blob], "proof.jpg", { type: "image/jpeg" });
}

type Props = { isPrivate: boolean; note?: string | null; hasPhoto?: boolean };

/** The note and photo of a finished goal. */
export function ProofFields({ isPrivate, note, hasPhoto }: Props) {
  const input = useRef<HTMLInputElement>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [message, setMessage] = useState("");

  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);

  async function choose() {
    const field = input.current!;
    const file = field.files?.[0];
    setPreview(null);
    setMessage("");
    if (!file) return;
    // Stops the form from sending the original while the smaller copy is made.
    field.setCustomValidity("The photo is still being prepared.");
    try {
      const small = await shrink(file);
      const files = new DataTransfer();
      files.items.add(small);
      field.files = files.files;
      setPreview(URL.createObjectURL(small));
    } catch {
      field.value = "";
      setMessage("This photo could not be opened. Choose another one.");
    }
    field.setCustomValidity("");
  }

  return (
    <>
      <label className="grid gap-1.5 font-medium">
        {isPrivate ? "Note only you can see (optional)" : "Note for your friends (optional)"}
        <textarea className="field font-normal" name="note" rows={2} maxLength={MAX_NOTE_LENGTH} defaultValue={note ?? ""} />
      </label>
      <label className="grid gap-1.5 font-medium">
        {hasPhoto ? "Replace the photo (optional)" : isPrivate ? "Photo only you can see (optional)" : "Photo as proof (optional)"}
        <input ref={input} className="field file-field font-normal" type="file" name="photo" accept="image/*" onChange={choose} />
      </label>
      {/* eslint-disable-next-line @next/next/no-img-element -- a local preview that never leaves the phone */}
      {preview && <img src={preview} alt="The photo you chose" className="max-h-48 w-auto justify-self-start rounded-lg" />}
      <p role="alert" className="text-bad empty:hidden">{message}</p>
    </>
  );
}
