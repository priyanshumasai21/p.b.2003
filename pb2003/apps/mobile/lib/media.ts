import * as ImagePicker from "expo-image-picker";
import * as FileSystem from "expo-file-system";
import * as MediaLibrary from "expo-media-library";
import * as Sharing from "expo-sharing";
import type { MediaKind } from "@pb2003/shared";
import type { UploadSource } from "@pb2003/shared";

export interface PickedMedia {
  source: UploadSource;
  kind: MediaKind;
  uri: string;
}

function mediaTypes(accepts: MediaKind[]): ImagePicker.MediaType[] {
  const t: ImagePicker.MediaType[] = [];
  if (accepts.includes("image")) t.push("images");
  if (accepts.includes("video")) t.push("videos");
  return t.length ? t : ["images"];
}

function toSource(a: ImagePicker.ImagePickerAsset): PickedMedia {
  const kind: MediaKind = a.type === "video" ? "video" : "image";
  const ext = (a.fileName?.split(".").pop() ?? a.uri.split(".").pop() ?? (kind === "video" ? "mp4" : "jpg")).toLowerCase();
  return {
    kind,
    uri: a.uri,
    source: {
      uri: a.uri,
      name: a.fileName ?? `pb2003-${Date.now()}.${ext}`,
      type: a.mimeType ?? (kind === "video" ? "video/mp4" : "image/jpeg"),
    },
  };
}

export async function pickFromLibrary(accepts: MediaKind[], multiple = false): Promise<PickedMedia[]> {
  const res = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: mediaTypes(accepts),
    allowsMultipleSelection: multiple,
    quality: 1,
    videoQuality: ImagePicker.UIImagePickerControllerQualityType.High,
  });
  return res.canceled ? [] : res.assets.map(toSource);
}

export async function captureWithCamera(accepts: MediaKind[]): Promise<PickedMedia[]> {
  const perm = await ImagePicker.requestCameraPermissionsAsync();
  if (!perm.granted) return [];
  const res = await ImagePicker.launchCameraAsync({
    mediaTypes: mediaTypes(accepts),
    quality: 1,
    videoMaxDuration: 60,
  });
  return res.canceled ? [] : res.assets.map(toSource);
}

/** Download a finished render and save it to Photos (or open the share sheet for formats Photos can't hold). */
export async function saveOrShare(url: string): Promise<"saved" | "shared"> {
  const name = url.split("/").pop() ?? `pb2003-${Date.now()}.mp4`;
  const dest = `${FileSystem.cacheDirectory}${Date.now()}-${name}`;
  const { uri } = await FileSystem.downloadAsync(url, dest);
  const photosOk = /\.(mp4|mov|png|jpe?g|gif)$/i.test(name);
  if (photosOk) {
    const perm = await MediaLibrary.requestPermissionsAsync(true);
    if (perm.granted) {
      await MediaLibrary.saveToLibraryAsync(uri);
      return "saved";
    }
  }
  await Sharing.shareAsync(uri);
  return "shared";
}
