import type { Metadata } from "next";
import { Literata } from "next/font/google";
import { NextIntlClientProvider, hasLocale } from "next-intl";
import {
  getMessages,
  getTranslations,
  setRequestLocale,
} from "next-intl/server";
import { notFound } from "next/navigation";
import Script from "next/script";
import { ThemeStyle } from "@/components/theme-style";
import { siteConfig } from "@/config/site";
import { env } from "@/lib/env";
import { baseOpenGraph } from "@/lib/seo";
import { locales, routing, resolveLocale } from "@/i18n/routing";
import "../globals.css";


/**
 * A serifa dos títulos — escolhida para casar com a LOGO, e não por gênero.
 *
 * ⚠️ **Era Playfair Display até 18/09/2026, e ela brigava com a marca.** A
 * direção do cliente pedia "serifada elegante nos títulos", e Playfair é a
 * resposta genérica a esse pedido: uma **Didone**, de contraste extremo e
 * serifas em fio de cabelo. A palavra "Prato" da logo é o oposto disso —
 * altura-x grande, bojos quase circulares, largura generosa e serifas
 * DISCRETAS, em cunha, que nascem do próprio traço. Postas lado a lado na
 * mesma largura, as duas não parecem do mesmo lugar.
 *
 * Literata tem as três coisas que a logo tem: altura-x grande, formas redondas
 * e serifa em cunha de contraste moderado. Vollkorn e Andada Pro ficaram perto
 * na mesma comparação; Faustina e Source Serif 4 são mais estreitas e formais;
 * Bitter e Zilla Slab são slab geométricas, longe da marca.
 *
 * E há a razão prática, que desempatou: `/cardapio` usa `font-serif` em
 * dezenas de nomes de prato em corpo miúdo, e Literata foi desenhada para
 * leitura em tela em tamanho pequeno — o que uma Didone de contraste alto faz
 * mal, porque o traço fino some.
 *
 * Servida pelo próprio domínio por `next/font`: não custa conexão nova e não
 * desloca o layout (`display: swap` mais métrica de reserva, que o Next cuida).
 */
const serifaDeTitulo = Literata({
  // Não `--font-serif`: esse nome é o token do tema em globals.css, e apontá-lo
  // para si mesmo seria circular.
  variable: "--font-serif-display",
  subsets: ["latin"],
  display: "swap",
});

/** Pre-render every locale at build time. */
export function generateStaticParams() {
  return locales.map((locale) => ({ locale }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const locale = resolveLocale((await params).locale);
  const t = await getTranslations({ locale, namespace: "metadata" });

  return {
    metadataBase: new URL(env.NEXT_PUBLIC_SITE_URL),
    title: {
      default: t("defaultTitle", { brand: siteConfig.name }),
      template: t("titleTemplate", { brand: siteConfig.name }),
    },
    description: t("description"),
    keywords: t("keywords"),
    applicationName: siteConfig.name,
    // `robots.txt` only *asks* crawlers to stay away; this meta tag is what
    // actually keeps an already-fetched page out of the results. Both are
    // driven by the same switch, which defaults to closed — so the field is
    // added while the site is unpublished and disappears entirely once
    // `SITE_INDEXABLE=true`. Spread, not assigned: the surrounding metadata
    // (title template, description, openGraph) must survive untouched, and an
    // indexable build must emit no robots directive at all.
    ...(env.SITE_INDEXABLE
      ? {}
      : { robots: { index: false, follow: false } as const }),
    // og/twitter title + description are intentionally omitted: Next derives
    // them from each page's `title`/`description`, so every route gets its own
    // social copy instead of the site default. `baseOpenGraph` is the single
    // source for type/siteName/locale + the shared OG image, reused by every
    // page's `localeMetadata` so the shallow metadata merge never drops them.
    openGraph: baseOpenGraph(locale),
    twitter: {
      card: "summary_large_image",
    },
  };
}

export default async function LocaleLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();

  // Enables static rendering for this locale (next-intl).
  setRequestLocale(locale);

  // Origem do Storage, para o `preconnect` abaixo. `URL` normaliza para só o
  // esquema + host, que é o que `preconnect` espera.
  const origemDasImagens = env.SUPABASE_URL
    ? new URL(env.SUPABASE_URL).origin
    : null;

  // Tudo menos o painel. `admin` é 57% do catálogo e não serve ao visitante.
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { admin: _painel, ...mensagensPublicas } = await getMessages();

  return (
    <html
      lang={locale}
      className={`${serifaDeTitulo.variable} h-full`}
    >
      <head>
        {/* Abre a conexão com o servidor de imagens ANTES de a primeira foto
            ser pedida. Toda imagem cadastrada pelo painel vem do Supabase, que
            é outro domínio: sem isto, a primeira foto paga DNS + TCP + TLS
            dentro do caminho crítico — e a primeira foto de uma página costuma
            ser o maior elemento dela.

            Só sai quando o Storage está configurado; num ambiente sem ele, um
            `preconnect` para lugar nenhum é desperdício de uma conexão. */}
        {origemDasImagens ? (
          <>
            <link rel="preconnect" href={origemDasImagens} />
            <link rel="dns-prefetch" href={origemDasImagens} />
          </>
        ) : null}
        {/* Uma paleta só: não há escolha guardada para aplicar antes da
            primeira pintura, e por isso o `suppressHydrationWarning` do <html>
            saiu junto — ele existia só porque aquele script mexia no elemento
            antes do React. */}
        <ThemeStyle />
        {/*
         * Sem JavaScript, o conteúdo que entra com animação APARECE.
         *
         * `globals.css` declara `[data-reveal] { opacity: 0 }`, e quem devolve a
         * opacidade é o `data-visible="true"` que o componente `Reveal` põe num
         * efeito, no cliente. O servidor entrega `data-visible="false"`: sem
         * script o atributo nunca vira e o elemento fica invisível para sempre.
         * Na galeria são todas as fotos, e a página parece vazia.
         *
         * ⚠️ **Não é o caso hipotético de quem desliga o script.** O mesmo
         * estado acontece quando o pacote de JavaScript não chega — 3G ruim,
         * bloqueador que engole um chunk. O HTML chega inteiro, o texto está
         * lá, e a pessoa vê uma página em branco. Isso é pior que um erro de
         * rede visível, porque não parece falha: parece restaurante sem
         * cardápio.
         *
         * ⚠️ **`<noscript>`, e não `@media (scripting: none)`.** A consulta de
         * mídia é mais elegante e resolve o mesmo caso, mas é do Media Queries
         * nível 5: navegador antigo a ignora, e navegador antigo é justamente
         * a população que também pode não estar executando o script.
         *
         * ⚠️ **O seletor é `html [data-reveal]`, e o `html` a mais não é
         * enfeite.** A regra que ele precisa vencer é `[data-reveal]` — mesma
         * especificidade —, e entre iguais decide a ORDEM DE ORIGEM, que aqui
         * depende de onde o bundler põe a folha de estilo. Eu havia escrito que
         * ela vivia em `@layer base` e que estilo fora de camada venceria
         * sozinho; ela não vive em camada nenhuma, está no topo do arquivo
         * dentro de um `@media (prefers-reduced-motion: no-preference)`, e
         * `@media` não muda especificidade. Um descendente a mais resolve sem
         * `!important` e sem depender de ordem. Não conflita com
         * `[data-reveal][data-visible="true"]`, que é mais específico mas pede a
         * mesma coisa: opacidade 1.
         *
         * `dangerouslySetInnerHTML` porque o conteúdo de `<noscript>` é texto
         * para o parser do navegador, não árvore de React.
         *
         * Guarda: `e2e/o-conteudo-aparece-sem-javascript.spec.ts`, que é o
         * único spec da suíte que roda com o script desligado.
         */}
        <noscript
          dangerouslySetInnerHTML={{
            __html:
              "<style>html [data-reveal]{opacity:1;transform:none;transition:none}</style>",
          }}
        />
      </head>
      <body className="flex min-h-full flex-col">
        {/* `messages` explícito, e o motivo é medido: sem a prop, o next-intl
            serializa o CATÁLOGO INTEIRO no payload de toda página. A namespace
            `admin` sozinha são 12 KB de textos de login, erros do WhatsApp e
            dicas de campo do cardápio — baixados por quem só quer ver o menu, e
            de novo a cada navegação interna.

            O painel recebe o catálogo completo no próprio layout dele. */}
        <NextIntlClientProvider messages={mensagensPublicas}>
          {children}
        </NextIntlClientProvider>
        {/* Vercel Web Analytics: conta visitas e páginas vistas. O script só existe
            no deploy da Vercel (em localhost responde 404, sem efeito). */}
        <Script src="/_vercel/insights/script.js" strategy="afterInteractive" />
      </body>
    </html>
  );
}
