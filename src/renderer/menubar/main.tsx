import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { MenubarApp } from './MenubarApp'
import '../styles/tokens.css'
import '../styles/app.css'
import './menubar.css'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <MenubarApp />
  </StrictMode>
)
