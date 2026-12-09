import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule, ReactiveFormsModule } from '@angular/forms';
import { TranslatePipe } from './pipes/translate.pipe';
import { LanguageSwitcher } from './components/language-switcher/language-switcher';

@NgModule({
  declarations: [TranslatePipe, LanguageSwitcher],
  imports: [CommonModule, FormsModule, ReactiveFormsModule],
  exports: [CommonModule, FormsModule, ReactiveFormsModule, TranslatePipe, LanguageSwitcher],
})
export class SharedModule {}
