import { NextResponse } from "next/server";
import {
  doc,
  getDoc,
  updateDoc,
  arrayUnion,
  arrayRemove,
} from "firebase/firestore";
import { db } from "@/lib/firebase";
import { requireAuthenticatedUser } from "@/lib/auth/server";

const playlistDoc = (id: string) => doc(db, "playlists", id);

class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

const assertOwnership = async (playlistId: string, uid: string) => {
  const ref = playlistDoc(playlistId);
  const snap = await getDoc(ref);
  if (!snap.exists()) {
    throw new HttpError(404, "Playlist not found.");
  }
  if (snap.data().ownerUid !== uid) {
    throw new HttpError(403, "Forbidden");
  }
  return ref;
};

const parseSongId = async (request: Request): Promise<string> => {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    throw new HttpError(400, "Invalid JSON body.");
  }
  const songId = (body as { songId?: unknown })?.songId;
  if (typeof songId !== "string" || !songId.trim()) {
    throw new HttpError(400, "Missing or invalid songId.");
  }
  return songId.trim();
};

const handleApiError = (error: unknown) => {
  console.error("Playlist songs API error:", error);
  if (error instanceof HttpError) {
    return NextResponse.json({ error: error.message }, { status: error.status });
  }
  if (error instanceof Error) {
    if (error.message === "Unauthorized") {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    if (error.message === "Forbidden") {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    if (error.message === "Playlist not found") {
      return NextResponse.json({ error: "Playlist not found." }, { status: 404 });
    }
  }
  return NextResponse.json(
    { error: "Internal server error." },
    { status: 500 }
  );
};

export async function POST(
  request: Request,
  { params }: { params: Promise<{ playlistId: string }> }
) {
  try {
    const user = await requireAuthenticatedUser(request);
    const songId = await parseSongId(request);
    const resolvedParams = await params;
    const ref = await assertOwnership(resolvedParams.playlistId, user.uid);
    await updateDoc(ref, { songIds: arrayUnion(songId) });
    return NextResponse.json({ success: true });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ playlistId: string }> }
) {
  try {
    const user = await requireAuthenticatedUser(request);
    const songId = await parseSongId(request);
    const resolvedParams = await params;
    const ref = await assertOwnership(resolvedParams.playlistId, user.uid);
    await updateDoc(ref, { songIds: arrayRemove(songId) });
    return NextResponse.json({ success: true });
  } catch (error) {
    return handleApiError(error);
  }
}
