import { Component, ElementRef, OnDestroy, inject, input, output, signal, viewChild } from '@angular/core';
import { FaceService } from '@core/biometric/face.service';

const ENROLL_FRAMES = 5;
const TIMEOUT_MS = 25000;
const EYE_OPEN = 0.26;
const EYE_CLOSED = 0.21;

/**
 * Opens the webcam and either:
 *  - mode "enroll": reads the face a few times and emits its descriptor (128 numbers), or
 *  - mode "verify": waits for a BLINK (simple liveness check, so a printed photo fails)
 *    and a face that matches `target`, then emits the descriptor.
 * The video is never recorded or uploaded; the camera turns off when finished.
 */
@Component({
  selector: 'app-face-scanner',
  standalone: false,
  templateUrl: './face-scanner.html',
  styleUrl: './face-scanner.scss',
})
export class FaceScanner implements OnDestroy {
  readonly mode = input<'enroll' | 'verify'>('enroll');
  readonly target = input<number[] | null>(null);
  readonly done = output<number[]>();
  readonly cancelled = output<void>();

  private readonly face = inject(FaceService);
  private readonly video = viewChild<ElementRef<HTMLVideoElement>>('video');

  protected readonly running = signal(false);
  protected readonly status = signal('');
  protected readonly error = signal('');
  private stream?: MediaStream;
  private stopped = false;

  async start(): Promise<void> {
    this.error.set('');
    this.stopped = false;
    this.running.set(true);
    try {
      this.status.set('Loading face recognition…');
      await this.face.load();
      this.status.set('Opening the camera…');
      this.stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: 640, height: 480 } });
      const video = this.video()!.nativeElement;
      video.srcObject = this.stream;
      await video.play();

      const descriptor = this.mode() === 'enroll' ? await this.enroll(video) : await this.verify(video);
      if (descriptor) this.done.emit(descriptor);
    } catch (err) {
      const name = (err as Error)?.name;
      this.error.set(
        name === 'NotAllowedError'
          ? 'Camera permission was denied. Allow the camera in the browser and try again.'
          : name === 'NotFoundError'
            ? 'No camera found on this device.'
            : 'Could not start face scan. Please try again.',
      );
      console.error(err);
    } finally {
      this.stop();
    }
  }

  cancel(): void {
    this.stop();
    this.cancelled.emit();
  }

  ngOnDestroy(): void {
    this.stop();
  }

  private async enroll(video: HTMLVideoElement): Promise<number[] | null> {
    const samples: number[][] = [];
    const deadline = Date.now() + TIMEOUT_MS;
    while (!this.stopped && samples.length < ENROLL_FRAMES && Date.now() < deadline) {
      this.status.set(`Look at the camera… (${samples.length}/${ENROLL_FRAMES})`);
      const frame = await this.face.readFrame(video);
      if (frame) samples.push(frame.descriptor);
      await this.wait(250);
    }
    if (samples.length < ENROLL_FRAMES) {
      if (!this.stopped) this.error.set("We couldn't see your face clearly. Use good light and try again.");
      return null;
    }
    return this.face.average(samples);
  }

  private async verify(video: HTMLVideoElement): Promise<number[] | null> {
    const target = this.target();
    if (!target) {
      this.error.set('Face login is not set up for this account.');
      return null;
    }
    let sawOpen = false;
    let sawClosed = false;
    let blinked = false;
    let matched: number[] | null = null;
    const deadline = Date.now() + TIMEOUT_MS;

    while (!this.stopped && Date.now() < deadline) {
      const frame = await this.face.readFrame(video);
      if (!frame) {
        this.status.set('Look at the camera…');
        continue;
      }
      if (this.face.isMatch(frame.descriptor, target)) matched = frame.descriptor;

      // Liveness: eyes open -> closed -> open again
      if (frame.eyeOpenness > EYE_OPEN) {
        if (sawClosed) blinked = true;
        sawOpen = true;
      } else if (sawOpen && frame.eyeOpenness < EYE_CLOSED) {
        sawClosed = true;
      }

      if (matched && blinked) return matched;
      this.status.set(matched ? 'Face recognised. Now blink once 👁️' : 'Checking your face… blink once 👁️');
    }
    if (!this.stopped) {
      this.error.set(matched ? "We didn't see you blink. Try again." : "Your face didn't match this account.");
    }
    return null;
  }

  private stop(): void {
    this.stopped = true;
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = undefined;
    this.running.set(false);
    this.status.set('');
  }

  private wait(ms: number): Promise<void> {
    return new Promise((r) => setTimeout(r, ms));
  }
}
