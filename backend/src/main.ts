import { AppModule } from './app.module.js';
import { arrancarApi } from './configuracion/arrancar-api.js';

await arrancarApi(AppModule, 'Urban Pulse Backend API');
