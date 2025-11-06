/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        primary: {
          light: '#f8f5f0', // Premium off-white
          dark: '#1F1F1A',
        },
        secondary: '#f5e6b3', // Premium off-yellow/beige
        accent: {
          light: '#fdfaf5', // Creamy white
          dark: '#2A2A1F',
        },
        beige: {
          light: '#f4dcb0', // Soft beige for chat bubbles
          cream: '#fefcf8', // Creamy white for receiver
        },
        text: {
          light: '#2C2416',
          dark: '#F9F8F4',
          secondary: '#6B6B5E',
        },
        border: {
          light: '#E8E4D8',
          dark: '#3A3A2F',
        }
      },
      fontFamily: {
        sans: ['Inter', 'Poppins', '-apple-system', 'BlinkMacSystemFont', 'Segoe UI', 'Roboto', 'sans-serif'],
      },
      fontWeight: {
        medium: '500',
      },
      borderRadius: {
        'message': '16px',
        'premium': '12px',
      },
      boxShadow: {
        'message': '0 2px 8px rgba(0,0,0,0.06)',
        'subtle': '0 1px 3px rgba(0,0,0,0.08)',
        'premium': '0 4px 12px rgba(0,0,0,0.08)',
      }
    },
  },
  plugins: [],
}





