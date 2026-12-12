/*
 * Notify SMS — plataforma de SMS marketing
 * Copyright (C) 2026 João Viola
 *
 * Este programa é software livre: pode redistribuí-lo e/ou modificá-lo sob
 * os termos da GNU Affero General Public License, versão 3 ou posterior,
 * publicada pela Free Software Foundation. Veja o ficheiro LICENSE.
 *
 * Distribuído na esperança de ser útil, mas SEM QUALQUER GARANTIA.
 */

import { createRoot } from 'react-dom/client'
import App from './App.tsx'
import './index.css'

createRoot(document.getElementById("root")!).render(<App />);
