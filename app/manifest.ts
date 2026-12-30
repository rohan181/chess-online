import type { MetadataRoute } from "next";

/** Lets phones add the game to the Home Screen, where it opens without browser bars. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Openfile: online chess",
    short_name: "Openfile",
    description: "Play chess online with a friend, a stranger or the computer.",
    start_url: "/",
    display: "fullscreen",
    background_color: "#101a21",
    theme_color: "#101a21",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
  };
}
