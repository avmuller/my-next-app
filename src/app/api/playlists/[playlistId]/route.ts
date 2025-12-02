import { NextResponse } from "next/server";
import {
  doc,
  getDoc,
  getDocs,
  collection,
  query,
  where,
  documentId,
} from "firebase/firestore";
import { db } from "@/lib/firebase";
import { requireAuthenticatedUser } from "@/lib/auth/server";
import type { Song } from "@/types/song";

const playlistDoc = (id: string) => doc(db, "playlists", id);
const songsCollection = collection(db, "songs");

class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

// Helper that splits the song ID list to Firestore-friendly chunks and fetches each chunk in parallel.
const fetchSongsByIds = async (ids: string[]): Promise<Song[]> => {
  if (ids.length === 0) return [];
  const chunks: string[][] = [];
  for (let i = 0; i < ids.length; i += 10) {
    chunks.push(ids.slice(i, i + 10));
  }
  const queries = chunks.map((chunk) =>
    getDocs(query(songsCollection, where(documentId(), "in", chunk)))
  );
  const snapshots = await Promise.all(queries);
  const songMap = new Map<string, Song>();
  snapshots.forEach((snapshot) => {
    snapshot.forEach((docSnap) => {
      songMap.set(docSnap.id, {
        id: docSnap.id,
        ...(docSnap.data() as Omit<Song, "id">),
      });
    });
  });
  return ids
    .map((id) => songMap.get(id))
    .filter((song): song is Song => Boolean(song));
};

const handleApiError = (error: unknown) => {
  console.error("Playlist detail API error:", error);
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
    if (error.message === "Playlist not found.") {
      return NextResponse.json({ error: "Playlist not found." }, { status: 404 });
    }
  }
  return NextResponse.json(
    { error: "Internal server error." },
    { status: 500 }
  );
};

export async function GET(
  request: Request,
  { params }: { params: Promise<{ playlistId: string }> }
) {
  try {
    const user = await requireAuthenticatedUser(request);
    const { playlistId } = await params;
    const playlistSnap = await getDoc(playlistDoc(playlistId));
    if (!playlistSnap.exists()) {
      throw new HttpError(404, "Playlist not found.");
    }
    const playlistData = playlistSnap.data();
    if (playlistData.ownerUid !== user.uid) {
      throw new HttpError(403, "Forbidden");
    }

    const songIds: string[] = Array.isArray(playlistData.songIds)
      ? playlistData.songIds
      : [];
    const songs = await fetchSongsByIds(songIds);

    return NextResponse.json({
      playlist: {
        id: playlistId,
        name: (playlistData.name as string) || "Untitled playlist",
        songIds,
      },
      songs,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
