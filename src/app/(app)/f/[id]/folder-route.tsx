"use client";

import { useParams } from "next/navigation";
import { FolderView } from "@/components/folder-view";

export function FolderRoute() {
  const { id } = useParams<{ id: string }>();
  return <FolderView key={id} id={id} />;
}
