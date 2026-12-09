import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule, ReactiveFormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { Navbar } from './components/navbar/navbar';
import { Footer } from './components/footer/footer';
import { FaqAssistant } from './components/faq-assistant/faq-assistant';
import { TranslatePipe } from './pipes/translate.pipe';
import { MoneyPipe } from './pipes/money.pipe';

const SHARED = [Navbar, Footer, FaqAssistant, TranslatePipe, MoneyPipe];

@NgModule({
  declarations: SHARED,
  imports: [CommonModule, RouterModule],
  exports: [CommonModule, FormsModule, ReactiveFormsModule, RouterModule, ...SHARED],
})
export class SharedModule {}
