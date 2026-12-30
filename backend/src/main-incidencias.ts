import { AplicacionIncidenciasModule } from './aplicacion-incidencias.module.js';
import { arrancarApi } from './configuracion/arrancar-api.js';

await arrancarApi(AplicacionIncidenciasModule, 'Urban Pulse Incidencias API');
