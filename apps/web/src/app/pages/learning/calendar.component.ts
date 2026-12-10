import { DatePipe } from '@angular/common';
import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { LearningApi } from '../../core/services/learning.api';

@Component({
  selector: 'app-calendar',
  imports: [FormsModule, DatePipe, RouterLink],
  template: `
    <div class="mx-auto max-w-4xl space-y-6 px-4 py-10 sm:px-6">
      <div class="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p class="eyebrow">Schedule · RFC 5545 Export</p>
          <h1 class="mt-1 text-3xl font-bold tracking-[-0.03em]">Learning Calendar</h1>
        </div>
        <div class="flex gap-2">
          <input type="month" [(ngModel)]="month" (change)="load()" class="!w-40 !py-1.5 !text-xs" />
          <button type="button" (click)="month = ''; load()" class="btn-secondary !py-1.5 !text-xs">All</button>
          <button type="button" (click)="downloadIcs()" class="btn-primary !py-1.5 !text-xs">Export .ics</button>
        </div>
      </div>

      <div class="space-y-3">
        @for (ev of events(); track ev.uid) {
          <div class="panel flex flex-wrap items-center justify-between gap-3 !p-4">
            <div>
              <span class="badge" [class]="ev.type === 'live' ? 'badge-ok' : ev.type === 'assignment' ? 'badge-warn' : 'badge-violet'">
                {{ ev.label }}
              </span>
              <p class="mt-1 font-bold">{{ ev.title }}</p>
              <p class="text-xs text-slate-500">{{ ev.courseTitle }} · {{ ev.startsAt | date: 'medium' }} ({{ ev.durationMinutes }}m)</p>
            </div>
            @if (ev.url.startsWith('http')) {
              <a [href]="ev.url" target="_blank" rel="noopener" class="btn-primary !py-1.5 !text-xs">Join ↗</a>
            } @else {
              <a [routerLink]="ev.url" class="btn-secondary !py-1.5 !text-xs">Open</a>
            }
          </div>
        } @empty {
          <p class="panel py-12 text-center text-xs text-slate-500">No live classes, deadlines, or drip unlock events found.</p>
        }
      </div>
    </div>
  `,
})
export class CalendarComponent implements OnInit {
  private readonly api = inject(LearningApi);
  readonly events = signal<any[]>([]);
  month = '';

  ngOnInit(): void { void this.load(); }

  async load(): Promise<void> {
    const res = await this.api.getMyCalendar(this.month).catch(() => ({ events: [] }));
    this.events.set(res.events);
  }

  async downloadIcs(): Promise<void> {
    const blob = await this.api.exportCalendarIcs();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'lokshala-calendar.ics';
    a.click();
    URL.revokeObjectURL(url);
  }
}
