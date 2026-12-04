import React from 'react';
import ReactDOM from 'react-dom/client';
import '@puckeditor/core/puck.css';
import '@xyflow/react/dist/style.css';
import './index.css';
import { installStudioAuthFetchInterceptor } from './lib/authFetch.js';
import { App } from './App.js';

installStudioAuthFetchInterceptor();

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
