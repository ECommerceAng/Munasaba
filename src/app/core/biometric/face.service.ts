import { Injectable } from '@angular/core';

type FaceApi = typeof import('@vladmandic/face-api');

/** Faces closer than this (euclidean distance) are the same person. Lower = stricter. */
export const FACE_MATCH_THRESHOLD = 0.5;

export interface FaceFrame {
  descriptor: number[]; // 128 numbers that describe the face (no image is kept)
  eyeOpenness: number; // eye aspect ratio, used to detect a blink
}

/**
 * Face recognition in the browser with face-api.js.
 * The library and its models are loaded only when needed (they are big).
 * Models are copied to /models by angular.json (from node_modules/@vladmandic/face-api/model).
 */
@Injectable({ providedIn: 'root' })
export class FaceService {
  private api?: Promise<FaceApi>;

  load(): Promise<FaceApi> {
    this.api ??= (async () => {
      const faceapi = await import('@vladmandic/face-api');
      await Promise.all([
        faceapi.nets.tinyFaceDetector.loadFromUri('/models'),
        faceapi.nets.faceLandmark68Net.loadFromUri('/models'),
        faceapi.nets.faceRecognitionNet.loadFromUri('/models'),
      ]);
      return faceapi;
    })();
    return this.api;
  }

  /** Reads one frame from the camera. Returns null when there is no (single) clear face. */
  async readFrame(video: HTMLVideoElement): Promise<FaceFrame | null> {
    const faceapi = await this.load();
    const result = await faceapi
      .detectSingleFace(video, new faceapi.TinyFaceDetectorOptions({ inputSize: 320, scoreThreshold: 0.5 }))
      .withFaceLandmarks()
      .withFaceDescriptor();
    if (!result) return null;

    const lm = result.landmarks;
    const eyeOpenness = (this.eyeAspectRatio(lm.getLeftEye()) + this.eyeAspectRatio(lm.getRightEye())) / 2;
    return { descriptor: Array.from(result.descriptor), eyeOpenness };
  }

  distance(a: number[], b: number[]): number {
    return Math.sqrt(a.reduce((sum, v, i) => sum + (v - b[i]) ** 2, 0));
  }

  isMatch(a: number[], b: number[]): boolean {
    return a.length === 128 && b.length === 128 && this.distance(a, b) < FACE_MATCH_THRESHOLD;
  }

  /** Average of several descriptors = a more stable "face print" for enrolment. */
  average(descriptors: number[][]): number[] {
    return descriptors[0].map((_, i) => descriptors.reduce((s, d) => s + d[i], 0) / descriptors.length);
  }

  /** Eye aspect ratio: ~0.3 when open, < 0.2 when closed. */
  private eyeAspectRatio(eye: { x: number; y: number }[]): number {
    const d = (p: { x: number; y: number }, q: { x: number; y: number }) => Math.hypot(p.x - q.x, p.y - q.y);
    return (d(eye[1], eye[5]) + d(eye[2], eye[4])) / (2 * d(eye[0], eye[3]));
  }
}
