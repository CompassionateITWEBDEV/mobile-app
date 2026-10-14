import { Platform } from 'react-native';
import { Directory, File, Paths } from 'expo-file-system';
import type { CameraView } from 'expo-camera';

export function purgeCameraCache(): boolean {
  if (Platform.OS === 'web') return true;
  try {
    const cameraDirectory = new Directory(Paths.cache, 'Camera');
    if (cameraDirectory.exists) cameraDirectory.delete();
    return true;
  } catch { return false; }
}
export async function capturePrivateFace(camera: CameraView): Promise<string> {
  let uri: string | undefined;
  try {
    const picture = await camera.takePictureAsync({ base64: true, quality: 0.4, exif: false });
    uri = picture?.uri;
    if (!picture?.base64) throw Error('Camera capture unavailable.');
    return picture.base64;
  } finally {
    if (uri && Platform.OS !== 'web') {
      const file = new File(uri);
      if (file.exists) file.delete();
    }
  }
}
