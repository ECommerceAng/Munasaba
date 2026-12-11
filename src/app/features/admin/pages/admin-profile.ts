import { Component } from '@angular/core';
import { Profile } from '../../account/pages/profile/profile';

@Component({
  selector: 'app-admin-profile',
  standalone: false,
  templateUrl: './admin-profile.html',
  styleUrl: './admin-profile.scss',
})
export class AdminProfile extends Profile {}
