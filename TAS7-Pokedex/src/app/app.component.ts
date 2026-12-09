import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { Pokemon, PokemonService } from './pokemon.service';

@Component({
  selector: 'app-root',
  standalone: true,
  templateUrl: './app.component.html'
})
export class AppComponent implements OnInit {
  private service = inject(PokemonService);
  readonly pokemon = signal<Pokemon[]>([]);
  readonly loading = signal(true);
  readonly error = signal('');
  readonly selectedIndex = signal(0);
  readonly selected = computed(() => this.pokemon()[this.selectedIndex()]);

  ngOnInit() { this.load(); }

  load() {
    this.loading.set(true);
    this.error.set('');
    this.service.getPokemon().subscribe({
      next: items => {
        this.pokemon.set(items);
        this.selectedIndex.set(0);
        this.loading.set(false);
      },
      error: () => {
        this.error.set('No se pudo conectar con PokéAPI. Revisa tu conexión e inténtalo otra vez.');
        this.loading.set(false);
      }
    });
  }

  move(step: number) {
    const total = this.pokemon().length;
    if (total) this.selectedIndex.update(index => (index + step + total) % total);
  }

  number(id: number) { return '#' + String(id).padStart(3, '0'); }

  imageError(event: Event) {
    const image = event.target as HTMLImageElement;
    if (!image.dataset.fallback) {
      image.dataset.fallback = 'true';
      image.src = 'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"%3E%3Ccircle cx="50" cy="50" r="43" fill="%23fff" stroke="%232c383c" stroke-width="6"/%3E%3Cpath d="M7 50a43 43 0 0 1 86 0Z" fill="%23e8344e"/%3E%3Cpath d="M7 50h86" stroke="%232c383c" stroke-width="7"/%3E%3Ccircle cx="50" cy="50" r="12" fill="%23fff" stroke="%232c383c" stroke-width="6"/%3E%3C/svg%3E';
    }
  }
}
