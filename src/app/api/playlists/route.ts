import { NextResponse } from "next/server";
import { db } from "@/lib/firebase";
import {
  collection,
  getDocs,
  query,
  where,
  addDoc,
} from "firebase/firestore";
import { requireAuthenticatedUser } from "@/lib/auth/server";

const playlistsCollection = collection(db, "playlists");

class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

const handleApiError = (error: unknown) => {
  console.error("Playlists API error:", error);
  if (error instanceof HttpError) {
    return NextResponse.json({ error: error.message }, { status: error.status });
  }
  if (error instanceof Error && error.message === "Unauthorized") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  return NextResponse.json(
    { error: "Internal server error." },
    { status: 500 }
  );
};

// Helper to ensure playlist names are reasonable in size, even if user submits a long value.
const sanitizeName = (name: string) => {
  const trimmed = name.trim();
  if (!trimmed) return "Untitled playlist";
  return trimmed.slice(0, 60);
};

export async function GET(request: Request) {
  try {
    const user = await requireAuthenticatedUser(request);
    const q = query(playlistsCollection, where("ownerUid", "==", user.uid));
    const snapshot = await getDocs(q);
    const playlists = snapshot.docs.map((docSnap) => {
      const data = docSnap.data();
      return {
        id: docSnap.id,
        name: (data.name as string) || "Untitled playlist",
        songIds: Array.isArray(data.songIds) ? data.songIds : [],
      };
    });
    return NextResponse.json({ playlists });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: Request) {
  try {
    const user = await requireAuthenticatedUser(request);
    let body: unknown;
    try {
      body = await request.json();
    } catch {
      throw new HttpError(400, "Invalid JSON body.");
    }
    const rawName = (body as { name?: unknown })?.name;
    if (rawName !== undefined && typeof rawName !== "string") {
      throw new HttpError(400, "Playlist name must be a string.");
    }
    const playlistName = sanitizeName(typeof rawName === "string" ? rawName : "");
    await addDoc(playlistsCollection, {
      ownerUid: user.uid,
      name: playlistName,
      songIds: [],
    });
    return NextResponse.json({ success: true });
  } catch (error) {
    return handleApiError(error);
  }
}
