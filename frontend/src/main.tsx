import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import './index.css';
import { BloqueoAutomatico, PantallaBloqueo } from './components/Bloqueo';
import { tokenDeLaDireccion } from './lib/api';
import { useStore } from './store/store';

// Gancho solo para las pruebas e2e y de accesibilidad (`?test`): expone el estado para recorrer vistas y diálogos.
if (new URLSearchParams(window.location.search).has('test')) (window as unknown as { __CTEM__: typeof useStore }).__CTEM__ = useStore;

// Servida por su propia API (`python -m app`): se conecta sola, sin pegar el token.
if (tokenDeLaDireccion()) useStore.getState().setSettings({ useApi: true, apiUrl: window.location.origin });

function Raiz() {
  const bloqueado = useStore((s) => s.seguridad.estado === 'bloqueado');
  return bloqueado ? <PantallaBloqueo /> : <><App /><BloqueoAutomatico /></>;
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Raiz />
  </StrictMode>,
);
