import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { forkJoin, map, switchMap, timeout } from 'rxjs';
import { environment } from '../environments/environment';

interface Resource { name: string; url: string; }
interface PokemonData {
  id: number;
  name: string;
  sprites: {
    front_default: string | null;
    other?: { 'official-artwork'?: { front_default: string | null } };
  };
  species: Resource;
  types: { type: Resource }[];
}
interface SpeciesData {
  names: { name: string; language: Resource }[];
  flavor_text_entries: { flavor_text: string; language: Resource }[];
}

export interface Pokemon {
  id: number;
  name: string;
  image: string;
  description: string;
  types: string[];
}

@Injectable({ providedIn: 'root' })
export class PokemonService {
  private http = inject(HttpClient);
  private api = environment.pokeApiUrl;

  getPokemon() {
    return this.http.get<{ results: Resource[] }>(this.api + '/pokemon', {
      params: { limit: 10, offset: 0 }
    }).pipe(
      switchMap(list => {
        const entries = list.results.slice(0, 10);
        if (entries.length !== 10) throw new Error('La API no devolvió diez Pokémon.');
        return forkJoin(entries.map(entry =>
          this.http.get<PokemonData>(this.api + '/pokemon/' + encodeURIComponent(entry.name)).pipe(
            switchMap(pokemon => this.http.get<SpeciesData>(
              this.api + '/pokemon-species/' + encodeURIComponent(pokemon.species.name)
            ).pipe(map(species => {
              const texts = species.flavor_text_entries;
              const description = texts.find(text => text.language.name === 'es')
                || texts.find(text => text.language.name === 'en');
              return {
                id: pokemon.id,
                name: species.names.find(name => name.language.name === 'es')?.name || pokemon.name,
                image: pokemon.sprites.other?.['official-artwork']?.front_default
                  || pokemon.sprites.front_default || '',
                description: description?.flavor_text.replace(/\s+/g, ' ').trim()
                  || 'Descripción no disponible.',
                types: pokemon.types.map(type => type.type.name)
              };
            })))
          )
        ));
      }),
      timeout(30000)
    );
  }
}
