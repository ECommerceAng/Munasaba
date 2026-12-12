import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule, ReactiveFormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { Navbar } from './components/navbar/navbar';
import { Footer } from './components/footer/footer';
import { FaqAssistant } from './components/faq-assistant/faq-assistant';
import { LanguageSwitcher } from './components/language-switcher/language-switcher';
import { TranslatePipe, KeyTranslatePipe } from './pipes/translate.pipe';
import { AiChat } from './components/ai-chat';
import { MoneyPipe } from './pipes/money.pipe';
import { RecordNamePipe } from './pipes/record-name.pipe';
import { RentalAvailability } from './components/rental-availability';
import { ConfirmationDialog } from './components/confirmation-dialog/confirmation-dialog';
import { FilterPanel, FilterSection } from './components/filter-panel';

const SHARED = [Navbar, Footer, FaqAssistant, TranslatePipe, KeyTranslatePipe, LanguageSwitcher, MoneyPipe, RecordNamePipe, RentalAvailability, AiChat, ConfirmationDialog, FilterPanel, FilterSection];

@NgModule({
  declarations: SHARED,
  imports: [CommonModule, FormsModule, ReactiveFormsModule, RouterModule],
  exports: [CommonModule, FormsModule, ReactiveFormsModule, RouterModule, ...SHARED],
})
export class SharedModule {}
