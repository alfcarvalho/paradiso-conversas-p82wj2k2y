/* Tailwind config for the frontend react app. This is where the app theme should be defined: https://v2.tailwindcss.com/docs/configuration. */
import type { Config } from 'tailwindcss'
import animatePlugin from 'tailwindcss-animate'
import typographyPlugin from '@tailwindcss/typography'
import aspectRatioPlugin from '@tailwindcss/aspect-ratio'

export default {
  darkMode: ['class'],
  content: [
    './pages/**/*.{ts,tsx}',
    './components/**/*.{ts,tsx}',
    './app/**/*.{ts,tsx}',
    './src/**/*.{ts,tsx}',
  ],
  prefix: '',
  theme: {
    container: {
      center: true,
      padding: '2rem',
      screens: {
        sm: '640px',
        md: '768px',
        lg: '1024px',
        xl: '1280px',
        '2xl': '1400px',
      },
    },
    extend: {
      fontFamily: {
        sans: ['Inter var', 'SF Pro Display', 'system-ui', 'sans-serif'],
        display: ['SF Pro Display', 'Inter var', 'system-ui', 'sans-serif'],
      },
      colors: {
        // -----------------------------------------------------------------
        // Paleta da marca Vínculo.
        //
        // As cores saem do próprio logo: o verde-petróleo #0A5359 (escola) e o
        // âmbar #DB831F (família). Sobrescrevemos as escalas `teal` e `amber`
        // do Tailwind com variantes harmônicas (mesmo matiz, saturação fixa),
        // em vez de criar nomes novos: assim as ~3.000 classes `teal-*` que já
        // existem no app passam a usar a cor da marca sem tocar em cada arquivo.
        //
        // Regra: matiz 185° para o verde, 32° para o âmbar. Só a luminosidade
        // muda ao longo da escala, o que mantém a família coesa.
        // -----------------------------------------------------------------
        teal: {
          50: '#EDFBFD',
          100: '#DBF8FB',
          200: '#B2F0F5',
          300: '#7BE5EF',
          400: '#3CD9E7',
          500: '#18B1BF',
          600: '#0F727B',
          700: '#0B5056',
          800: '#083F44',
          900: '#062E32',
          950: '#041D20',
        },
        amber: {
          50: '#FCF5ED',
          100: '#F9E9D7',
          200: '#F4D3AF',
          300: '#EBB475',
          400: '#E49944',
          500: '#DB831F',
          600: '#B76E1A',
          700: '#8F5614',
          800: '#744611',
          900: '#5E380D',
          950: '#311D07',
        },
        // Superfícies do sistema, todas derivadas do verde da marca.
        ink: {
          DEFAULT: '#062E32',
          950: '#041D20',
          900: '#062E32',
          800: '#083F44',
          700: '#0B5056',
          600: '#0F727B',
          line: '#0A454B',
          soft: '#123E43',
        },
        // Fundo claro e linhas do conteúdo.
        paper: '#F6FAFB',
        hairline: '#DDE8E9',
        border: 'hsl(var(--border))',
        input: 'hsl(var(--input))',
        ring: 'hsl(var(--ring))',
        background: 'hsl(var(--background))',
        foreground: 'hsl(var(--foreground))',
        primary: {
          DEFAULT: 'hsl(var(--primary))',
          foreground: 'hsl(var(--primary-foreground))',
        },
        secondary: {
          DEFAULT: 'hsl(var(--secondary))',
          foreground: 'hsl(var(--secondary-foreground))',
        },
        destructive: {
          DEFAULT: 'hsl(var(--destructive))',
          foreground: 'hsl(var(--destructive-foreground))',
        },
        muted: {
          DEFAULT: 'hsl(var(--muted))',
          foreground: 'hsl(var(--muted-foreground))',
        },
        accent: {
          DEFAULT: 'hsl(var(--accent))',
          foreground: 'hsl(var(--accent-foreground))',
        },
        popover: {
          DEFAULT: 'hsl(var(--popover))',
          foreground: 'hsl(var(--popover-foreground))',
        },
        card: {
          DEFAULT: 'hsl(var(--card))',
          foreground: 'hsl(var(--card-foreground))',
        },
        sidebar: {
          DEFAULT: 'hsl(var(--sidebar-background))',
          foreground: 'hsl(var(--sidebar-foreground))',
          primary: 'hsl(var(--sidebar-primary))',
          'primary-foreground': 'hsl(var(--sidebar-primary-foreground))',
          accent: 'hsl(var(--sidebar-accent))',
          'accent-foreground': 'hsl(var(--sidebar-accent-foreground))',
          border: 'hsl(var(--sidebar-border))',
          ring: 'hsl(var(--sidebar-ring))',
        },
        chart: {
          1: 'hsl(var(--chart-1))',
          2: 'hsl(var(--chart-2))',
          3: 'hsl(var(--chart-3))',
          4: 'hsl(var(--chart-4))',
          5: 'hsl(var(--chart-5))',
        },
      },
      borderRadius: {
        lg: 'var(--radius)',
        md: 'calc(var(--radius) - 2px)',
        sm: 'calc(var(--radius) - 4px)',
      },
      transitionProperty: {
        width: 'width',
        height: 'height',
      },
      boxShadow: {
        subtle: '0 1px 3px 0 rgba(0, 0, 0, 0.05), 0 1px 2px 0 rgba(0, 0, 0, 0.03)',
        elevation: '0 4px 20px rgba(0, 0, 0, 0.05)',
      },
      transitionTimingFunction: {
        apple: 'cubic-bezier(0.42, 0, 0.58, 1)',
      },
    },
  },
  plugins: [animatePlugin, typographyPlugin, aspectRatioPlugin],
} satisfies Config
