import { Component, ElementRef, EventEmitter, Output, ViewChild } from '@angular/core';
import { RentalTranslatePipe } from '../rental-translate.pipe';

@Component({
  selector: 'app-rental-signature-pad',
  standalone: true,
  imports: [RentalTranslatePipe],
  templateUrl: './rental-signature-pad.html',
  styleUrl: './rental-signature-pad.scss',
})
export class RentalSignaturePad {
  @ViewChild('canvas', { static: true }) private canvasRef!: ElementRef<HTMLCanvasElement>;
  @Output() readonly signatureChange = new EventEmitter<string | null>();

  private drawing = false;
  private hasInk = false;
  private previousPoint = { x: 0, y: 0 };

  protected startDrawing(event: PointerEvent): void {
    const canvas = this.canvasRef.nativeElement;
    const context = canvas.getContext('2d');
    if (!context) return;
    canvas.setPointerCapture(event.pointerId);
    this.drawing = true;
    this.hasInk = true;
    this.previousPoint = this.point(event);
    context.beginPath();
    context.arc(this.previousPoint.x, this.previousPoint.y, 1.5, 0, Math.PI * 2);
    context.fillStyle = '#17251f';
    context.fill();
    event.preventDefault();
  }

  protected continueDrawing(event: PointerEvent): void {
    if (!this.drawing) return;
    const context = this.canvasRef.nativeElement.getContext('2d');
    if (!context) return;
    const next = this.point(event);
    context.beginPath();
    context.moveTo(this.previousPoint.x, this.previousPoint.y);
    context.lineTo(next.x, next.y);
    context.lineWidth = 3;
    context.lineCap = 'round';
    context.lineJoin = 'round';
    context.strokeStyle = '#17251f';
    context.stroke();
    this.previousPoint = next;
    event.preventDefault();
  }

  protected finishDrawing(): void {
    if (!this.drawing) return;
    this.drawing = false;
    this.signatureChange.emit(this.hasInk ? this.canvasRef.nativeElement.toDataURL('image/png') : null);
  }

  protected clear(): void {
    const canvas = this.canvasRef.nativeElement;
    canvas.getContext('2d')?.clearRect(0, 0, canvas.width, canvas.height);
    this.hasInk = false;
    this.drawing = false;
    this.signatureChange.emit(null);
  }

  private point(event: PointerEvent): { x: number; y: number } {
    const canvas = this.canvasRef.nativeElement;
    const rect = canvas.getBoundingClientRect();
    return {
      x: (event.clientX - rect.left) * canvas.width / rect.width,
      y: (event.clientY - rect.top) * canvas.height / rect.height,
    };
  }
}
