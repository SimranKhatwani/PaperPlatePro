/**
 * @file Frontend entry point — mounts the root PaperFlow ERP React application.
 */
import { createRoot } from 'react-dom/client';
import App from './App.jsx';
import './index.css';

createRoot(document.getElementById('root')).render(<App />);
