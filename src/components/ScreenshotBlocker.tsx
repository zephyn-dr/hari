import { useEffect } from 'react';

interface ScreenshotBlockerProps {
  enabled?: boolean;
  onAttempt?: () => void;
}

export function ScreenshotBlocker({ enabled = true, onAttempt }: ScreenshotBlockerProps) {
  useEffect(() => {
    if (!enabled) return;

    // Disable right-click context menu
    const disableRightClick = (e: MouseEvent) => {
      e.preventDefault();
      if (onAttempt) onAttempt();
    };

    // Disable common screenshot shortcuts
    const disableScreenshotKeys = (e: KeyboardEvent) => {
      // Disable Print Screen, Alt+Print Screen, Windows+Print Screen
      if (e.key === 'PrintScreen' || 
          (e.altKey && e.key === 'PrintScreen') ||
          (e.metaKey && e.shiftKey && e.key === '3') || // Mac screenshot
          (e.metaKey && e.shiftKey && e.key === '4') || // Mac screenshot
          (e.metaKey && e.shiftKey && e.key === '5') || // Mac screenshot
          (e.ctrlKey && e.shiftKey && e.key === 'S') || // Some screenshot tools
          (e.ctrlKey && e.altKey && e.key === 'S')) {   // Some screenshot tools
        e.preventDefault();
        if (onAttempt) onAttempt();
      }
    };

    // Disable F12 developer tools and inspect element
    const disableDevTools = (e: KeyboardEvent) => {
      if (e.key === 'F12' || 
          (e.ctrlKey && e.shiftKey && e.key === 'I') ||
          (e.ctrlKey && e.shiftKey && e.key === 'C') ||
          (e.ctrlKey && e.shiftKey && e.key === 'J') ||
          (e.ctrlKey && e.key === 'U')) {
        e.preventDefault();
        if (onAttempt) onAttempt();
      }
    };

    // Disable drag and drop
    const disableDragDrop = (e: DragEvent) => {
      e.preventDefault();
    };

    // Disable text selection
    const disableSelection = (e: Event) => {
      e.preventDefault();
    };

    // Add event listeners
    document.addEventListener('contextmenu', disableRightClick);
    document.addEventListener('keydown', disableScreenshotKeys);
    document.addEventListener('keydown', disableDevTools);
    document.addEventListener('dragstart', disableDragDrop);
    document.addEventListener('selectstart', disableSelection);

    // CSS to prevent text selection and dragging
    const style = document.createElement('style');
    style.textContent = `
      * {
        -webkit-user-select: none !important;
        -moz-user-select: none !important;
        -ms-user-select: none !important;
        user-select: none !important;
        -webkit-user-drag: none !important;
        -khtml-user-drag: none !important;
        -moz-user-drag: none !important;
        -o-user-drag: none !important;
        user-drag: none !important;
      }
      
      /* Disable image dragging */
      img {
        -webkit-user-drag: none !important;
        -khtml-user-drag: none !important;
        -moz-user-drag: none !important;
        -o-user-drag: none !important;
        user-drag: none !important;
        pointer-events: none !important;
      }
      
      /* Hide scrollbars to prevent screenshot clues */
      ::-webkit-scrollbar {
        display: none;
      }
      
      /* Disable print styles */
      @media print {
        * {
          display: none !important;
        }
      }
    `;
    document.head.appendChild(style);

    // Blur window when losing focus (potential screenshot attempt)
    const handleVisibilityChange = () => {
      if (document.hidden) {
        document.body.style.filter = 'blur(10px)';
        if (onAttempt) onAttempt();
      } else {
        document.body.style.filter = 'none';
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);

    // Cleanup function
    return () => {
      document.removeEventListener('contextmenu', disableRightClick);
      document.removeEventListener('keydown', disableScreenshotKeys);
      document.removeEventListener('keydown', disableDevTools);
      document.removeEventListener('dragstart', disableDragDrop);
      document.removeEventListener('selectstart', disableSelection);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      
      if (style.parentNode) {
        style.parentNode.removeChild(style);
      }
      
      document.body.style.filter = 'none';
    };
  }, [enabled, onAttempt]);

  return null; // This component doesn't render anything
}