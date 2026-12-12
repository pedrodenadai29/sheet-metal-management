// ========================================
// VARIÁVEIS GLOBAIS PARA ARMAZENAR DADOS
// ========================================
let solicitacoesOriginais = [];
let chapasOriginais = [];
let bobinasOriginais = [];
let usuariosOriginais = [];
let loginRealizadoNestaSessao = false;
let gerenteLogado = false;
let usuarioLogado = null;

// ===== API LOCAL =====
const API_BASE_URL = '';

// ===== SISTEMA DE INATIVIDADE =====
const INATIVIDADE_MS = 30 * 60 * 1000; // 30 minutos
const CHAVE_SESSAO_LOCAL = 'facchini_sessao_local';
const CHAVE_ULTIMA_ATIVIDADE = 'facchini_ultima_atividade';
const CHAVE_TOKEN_LOCAL = 'facchini_portal_chapas_token';

let timerInatividade = null;
let avisoInatividade = null;
let avisoJaAtivo = false;
let logoutPorInatividade = false;

function exibirBotaoUploadSeGerente() {
    const btn = document.getElementById('btn-upload-consumo');
    if (!btn) return;
    btn.style.display = gerenteLogado ? 'inline-flex' : 'none';
    btn.style.alignItems = 'center';
    btn.style.gap = '6px';
}

function salvarSessaoLocal(dadosUsuario, token = null) {
    usuarioLogado = {
        id: dadosUsuario.id,
        nome: dadosUsuario.nome || dadosUsuario.funcionario || '',
        funcionario: dadosUsuario.funcionario || dadosUsuario.nome || '',
        email: dadosUsuario.email,
        perfil: dadosUsuario.perfil,
        ativo: dadosUsuario.ativo,
        recebe_email: dadosUsuario.recebe_email === true,
        recebe_nova_solicitacao:
            dadosUsuario.recebe_nova_solicitacao === true,
        recebe_status_solicitacao:
            dadosUsuario.recebe_status_solicitacao === true,
        recebe_codigo_criado:
            dadosUsuario.recebe_codigo_criado === true
    };

    localStorage.setItem(
        CHAVE_SESSAO_LOCAL,
        JSON.stringify(usuarioLogado)
    );

    localStorage.setItem(
        CHAVE_ULTIMA_ATIVIDADE,
        Date.now().toString()
    );

    if (token) {
        sessionStorage.setItem(CHAVE_TOKEN_LOCAL, token);
    }
}

function obterSessaoLocal() {
    try {
        const valor = localStorage.getItem(CHAVE_SESSAO_LOCAL);
        return valor ? JSON.parse(valor) : null;
    } catch (error) {
        console.error('Erro ao ler sessao local:', error);
        return null;
    }
}

function obterTokenLocal() {
    return sessionStorage.getItem(CHAVE_TOKEN_LOCAL) || '';
}

function usuarioEhAdministrador(usuario) {
    return String(usuario?.perfil || '')
        .trim()
        .toUpperCase() === 'ADMINISTRADOR';
}

async function apiFetch(caminho, opcoes = {}) {
    const headers = new Headers(opcoes.headers || {});
    const token = obterTokenLocal();

    if (token && !headers.has('Authorization')) {
        headers.set('Authorization', `Bearer ${token}`);
    }

    if (
        opcoes.body &&
        !(opcoes.body instanceof FormData) &&
        !headers.has('Content-Type')
    ) {
        headers.set('Content-Type', 'application/json');
    }

    return fetch(`${API_BASE_URL}${caminho}`, {
        ...opcoes,
        headers
    });
}

async function apiJson(caminho, opcoes = {}) {
    const resposta = await apiFetch(caminho, opcoes);
    const corpo = await resposta.json().catch(() => ({}));

    if (!resposta.ok) {
        if (resposta.status === 401 && obterTokenLocal()) {
            encerrarSessaoLocal();
        }

        throw new Error(
            corpo.message || `Erro HTTP ${resposta.status}`
        );
    }

    return corpo;
}

async function ativarSessaoNaInterface(usuario, token) {
    salvarSessaoLocal(usuario, token);

    loginRealizadoNestaSessao = true;
    gerenteLogado = usuarioEhAdministrador(usuario);

    document.body.classList.remove('checking-session', 'booting');
    document.body.classList.toggle('gerente-logado', gerenteLogado);

    const modal = document.getElementById('login-modal');

    if (modal) {
        modal.classList.remove('open');
        modal.style.display = '';
    }

    esconderWelcome();

    const areaUsuario = document.getElementById('area-usuario');
    if (areaUsuario) areaUsuario.style.display = 'flex';

    const nomeEl = document.getElementById('nome-usuario-logado');

    if (nomeEl) {
        nomeEl.textContent =
            usuario.nome ||
            usuario.funcionario ||
            usuario.email ||
            '';
    }

    const btnGerencia = document.getElementById('btn-acesso-gerencia');
    if (btnGerencia) btnGerencia.style.display = 'none';

    document.querySelectorAll('.admin-only').forEach(elemento => {
        if (gerenteLogado) {
            elemento.style.setProperty(
                'display',
                'inline-flex',
                'important'
            );
        } else {
            elemento.style.display = 'none';
        }
    });

    exibirBotaoUploadSeGerente?.();
    resetarTimerInatividade();

    await carregarDados();

    if (
        typeof inicializarConsumo === 'function'
    ) {
        await inicializarConsumo();
    }

    if (gerenteLogado) {
        requestAnimationFrame(() => {
            requestAnimationFrame(() => {
                navegarParaAba('aba-historico');
            });
        });
    }
}

function encerrarSessaoLocal() {
    loginRealizadoNestaSessao = false;
    gerenteLogado = false;
    usuarioLogado = null;

    document.body.classList.remove('gerente-logado');

    clearTimeout(timerInatividade);
    clearTimeout(avisoInatividade);
    fecharAvisoInatividade?.();

    localStorage.removeItem(CHAVE_SESSAO_LOCAL);
    localStorage.removeItem(CHAVE_ULTIMA_ATIVIDADE);
    sessionStorage.removeItem(CHAVE_TOKEN_LOCAL);

    document.getElementById('login-modal')?.classList.remove('open');
    mostrarWelcome();

    document.querySelectorAll('.admin-only').forEach(el => {
        el.style.display = 'none';
    });

    const areaUsuario = document.getElementById('area-usuario');
    if (areaUsuario) areaUsuario.style.display = 'none';

    const nomeEl = document.getElementById('nome-usuario-logado');
    if (nomeEl) nomeEl.textContent = '';

    const btnGerencia = document.getElementById('btn-acesso-gerencia');
    if (btnGerencia) btnGerencia.style.display = 'flex';

    exibirBotaoUploadSeGerente?.();

    if (logoutPorInatividade) {
        mostrarToastInatividade?.();
        logoutPorInatividade = false;
    }

    filtrarTabelaChapas?.();
    filtrarTabelaBobinas?.();

    const botaoSolicitacao = document.querySelector('button[onclick*="aba-solicitacao"]');
    if (botaoSolicitacao) abrirAbaMain('aba-solicitacao', botaoSolicitacao);
}

function resetarTimerInatividade() {
    if (avisoJaAtivo) return;

    clearTimeout(timerInatividade);
    clearTimeout(avisoInatividade);

    if (!gerenteLogado) return;

    localStorage.setItem(CHAVE_ULTIMA_ATIVIDADE, Date.now().toString());

    avisoInatividade = setTimeout(() => {
        if (!gerenteLogado) return;
        avisoJaAtivo = true;
        mostrarAvisoInatividade?.();
    }, INATIVIDADE_MS - 5 * 60 * 1000);

    timerInatividade = setTimeout(() => {
        if (!gerenteLogado) return;
        avisoJaAtivo = false;
        fecharAvisoInatividade?.();
        logoutPorInatividade = true;
        encerrarSessaoLocal();
    }, INATIVIDADE_MS);
}

function mostrarAvisoInatividade() {
    let aviso = document.getElementById('aviso-inatividade');
    if (!aviso) {
        aviso = document.createElement('div');
        aviso.id = 'aviso-inatividade';
        aviso.style.cssText = `
            position: fixed; bottom: 24px; right: 24px; z-index: 99998;
            background: #0f172a; color: #fff; border-radius: 12px;
            padding: 16px 20px; box-shadow: 0 8px 32px rgba(0,0,0,0.4);
            font-family: Inter, sans-serif; font-size: 0.88rem; max-width: 320px;
            border: 1px solid rgba(255,255,255,0.1);
            animation: slideUp 0.4s cubic-bezier(0.16,1,0.3,1) both;
        `;
        aviso.innerHTML = `
            <div style="display:flex;gap:12px;align-items:flex-start;">
                <span style="font-size:1.3rem;flex-shrink:0;">⏱️</span>
                <div>
                    <strong style="display:block;margin-bottom:4px;color:#fff;">Sessão expirando</strong>
                    <span style="color:rgba(255,255,255,0.6);">Você será desconectado em 5 minutos por inatividade.</span>
                    <button onclick="resetarTimerInatividade(); fecharAvisoInatividade();"
                        style="margin-top:10px;background:#e60000;color:#fff;border:none;
                               border-radius:7px;padding:7px 16px;cursor:pointer;
                               font-weight:700;font-size:0.82rem;width:100%;">
                        Continuar sessão
                    </button>
                </div>
            </div>
        `;
        document.body.appendChild(aviso);
    }
    aviso.style.display = 'block';
}

function fecharAvisoInatividade() {
    avisoJaAtivo = false;
    const aviso = document.getElementById('aviso-inatividade');
    if (aviso) aviso.style.display = 'none';
}

function mostrarToastInatividade() {
    const toast = document.createElement('div');
    toast.style.cssText = `
        position: fixed; top: 24px; left: 50%; transform: translateX(-50%);
        z-index: 99999; background: #0f172a; color: #fff;
        border-radius: 10px; padding: 12px 24px;
        font-family: Inter, sans-serif; font-size: 0.88rem;
        box-shadow: 0 8px 24px rgba(0,0,0,0.35);
        border: 1px solid rgba(255,255,255,0.08);
        animation: fadeSlideUp 0.4s ease both;
    `;
    toast.textContent = '🔒 Sessão encerrada por inatividade.';
    document.body.appendChild(toast);
    setTimeout(() => toast.remove(), 4000);
}

// Escuta eventos de atividade do usuário
['mousemove', 'mousedown', 'keydown', 'touchstart', 'scroll', 'click'].forEach(evento => {
    document.addEventListener(evento, resetarTimerInatividade, { passive: true });
});

// A autenticacao agora e controlada pela API local.

document.addEventListener('DOMContentLoaded', () => {
    verificarSessaoExistente();
    aplicarLimitesDeDigitacao();

    setInterval(() => {
        carregarDados();
    }, 30000);

    const loginForm = document.getElementById('meu-form-login');
    if (loginForm) {
        loginForm.addEventListener('submit', function (e) {
            e.preventDefault();
            realizarLogin();
        });
    }

    // --- FILTRO DO HISTÓRICO ---
    const inputFiltro = document.getElementById('filtroHistoricoInput');
    if (inputFiltro) {
        inputFiltro.addEventListener('input', function () {
            const termoBusca = this.value.toLowerCase();
            const tabelaBody = document.getElementById('tabelaSolicitacoes');
            if (!tabelaBody) return;
            const linhas = tabelaBody.getElementsByTagName('tr');
            for (let i = 0; i < linhas.length; i++) {
                if (linhas[i].cells.length <= 1) continue;
                linhas[i].style.display = linhas[i].textContent.toLowerCase().includes(termoBusca) ? '' : 'none';
            }
        });
    }
});

async function verificarSessaoExistente() {
    try {
        const sessao = obterSessaoLocal();
        const token = obterTokenLocal();

        if (!sessao || !token) {
            localStorage.removeItem(CHAVE_SESSAO_LOCAL);
            sessionStorage.removeItem(CHAVE_TOKEN_LOCAL);

            await carregarDados();
            mostrarWelcome();
            return;
        }

        const ultimaAtividade =
            localStorage.getItem(CHAVE_ULTIMA_ATIVIDADE);

        if (ultimaAtividade) {
            const tempoInativo =
                Date.now() - parseInt(ultimaAtividade, 10);

            if (tempoInativo >= INATIVIDADE_MS) {
                logoutPorInatividade = true;
                encerrarSessaoLocal();
                await carregarDados();
                return;
            }
        }

        const resposta = await fetch(
            `${API_BASE_URL}/api/auth/me`,
            {
                headers: {
                    Authorization: `Bearer ${token}`
                }
            }
        );

        const corpo = await resposta.json().catch(() => ({}));

        if (!resposta.ok || !corpo.usuario) {
            throw new Error(
                corpo.message || 'Sessao invalida ou expirada.'
            );
        }

        await ativarSessaoNaInterface(corpo.usuario, token);
    } catch (error) {
        console.error('Erro ao validar sessao:', error);
        encerrarSessaoLocal();

        try {
            await carregarDados();
        } catch (_) {
            // Mantem a tela inicial disponivel.
        }
    } finally {
        document.body.classList.remove('checking-session', 'booting');
        removerBootOverlay?.();
    }
}

// ===== SCROLL PERSISTENTE POR ABA =====
const scrollPorAba = {};
let abaAtiva = null;

function salvarScrollAba(abaId) {
    const container = document.querySelector('.main-content');
    if (container) scrollPorAba[abaId] = container.scrollTop;
}

function restaurarScrollAba(abaId) {
    const container = document.querySelector('.main-content');
    if (!container) return;
    requestAnimationFrame(() => {
        container.scrollTop = scrollPorAba[abaId] ?? 0;
    });
}

// ===== ABRIR ABAS PRINCIPAIS =====
let graficosJaRenderizados = false;
let rafGraficosOcorrencias = null;

function obterElementoOcorrencias() {
  return document.getElementById('aba-ocorrencias');
}

function abaOcorrenciasVisivel() {
  const aba = obterElementoOcorrencias();
  if (!aba) return false;

  const estilo = window.getComputedStyle(aba);
  const visivel = aba.classList.contains('show') &&
                  estilo.display !== 'none' &&
                  aba.offsetWidth > 0 &&
                  aba.offsetHeight > 0;

  return visivel;
}

function canvasGraficosProntos() {
  const canvasLinha = document.getElementById('graficoSolicitacoes');
  const canvasDonut = document.getElementById('graficoDonutDecisao');

  if (!canvasLinha || !canvasDonut) return false;

  const wrapLinha = canvasLinha.parentElement;
  const wrapDonut = canvasDonut.parentElement;

  return (
    canvasLinha.offsetWidth > 0 &&
    canvasDonut.offsetWidth > 0 &&
    wrapLinha &&
    wrapDonut &&
    wrapLinha.offsetWidth > 0 &&
    wrapLinha.offsetHeight > 0 &&
    wrapDonut.offsetWidth > 0 &&
    wrapDonut.offsetHeight > 0
  );
}

function forcarResizeGraficosExistentes() {
  if (meuGrafico && typeof meuGrafico.resize === 'function') {
    meuGrafico.resize();
    meuGrafico.update('none');
  }

  if (meuGraficoDonut && typeof meuGraficoDonut.resize === 'function') {
    meuGraficoDonut.resize();
    meuGraficoDonut.update('none');
  }

  if (meuGraficoStatusBarras && typeof meuGraficoStatusBarras.resize === 'function') {
    meuGraficoStatusBarras.resize();
    meuGraficoStatusBarras.update('none');
  }
}

function renderizarGraficosQuandoAbaEstiverPronta() {
    const anoAtual = new Date().getFullYear().toString();
    const ano = document.getElementById('filtroAnoVolume')?.value || anoAtual;
    const mes = document.getElementById('filtroMesVolume')?.value || '';

    requestAnimationFrame(() => {
        requestAnimationFrame(() => {
            renderizarGraficos(ultimos30Ativo ? 30 : null, ano, mes);

            requestAnimationFrame(() => {
                if (meuGrafico && typeof meuGrafico.resize === 'function') {
                    meuGrafico.resize();
                    meuGrafico.update('none');
                }

                if (meuGraficoDonut && typeof meuGraficoDonut.resize === 'function') {
                    meuGraficoDonut.resize();
                    meuGraficoDonut.update('none');
                }

                window.dispatchEvent(new Event('resize'));
            });
        });
    });
}

function agendarRenderizacaoGraficosOcorrencias() {
  if (rafGraficosOcorrencias) {
    cancelAnimationFrame(rafGraficosOcorrencias);
    rafGraficosOcorrencias = null;
  }

  const tentar = (tentativa = 0) => {
    rafGraficosOcorrencias = requestAnimationFrame(() => {
      const anoAtual = new Date().getFullYear().toString();
      const ano = document.getElementById('filtroAnoVolume')?.value || anoAtual;
      const mes = document.getElementById('filtroMesVolume')?.value || '';

      if (!abaOcorrenciasVisivel() || !canvasGraficosProntos()) {
        if (tentativa < 12) {
          tentar(tentativa + 1);
        }
        return;
      }

      renderizarGraficos(ultimos30Ativo ? 30 : null, ano, mes);

      requestAnimationFrame(() => {
        forcarResizeGraficosExistentes();
        window.dispatchEvent(new Event('resize'));
      });
    });
  };

  tentar();
}

function abrirAbaMain(abaId, botaoClicado) {
    if (abaAtiva) salvarScrollAba(abaAtiva);

    const abas = document.querySelectorAll('.main-tab-content');
    const botoes = document.querySelectorAll('.main-tab-btn');
    abas.forEach(aba => aba.classList.remove('show'));
    botoes.forEach(btn => btn.classList.remove('active'));

    // ➕ Limpa erros de validação ao trocar de aba
    document.querySelectorAll('.sol-toast-error').forEach(t => t.classList.remove('show'));
    document.querySelectorAll('.sol-field-error').forEach(e => e.remove());
    document.querySelectorAll('.input-error').forEach(i => i.classList.remove('input-error'));

    document.getElementById(abaId).classList.add('show');
    if (botaoClicado) botaoClicado.classList.add('active');

    if (abaId === 'aba-ocorrencias') {
    graficosJaRenderizados = true;
    renderizarGraficosQuandoAbaEstiverPronta();
    }

    if (abaId === 'aba-consumo') {
    inicializarConsumo();
    requestAnimationFrame(() => {
        requestAnimationFrame(() => {
            if (typeof renderizarTendenciaRecorrente === 'function') {
                renderizarTendenciaRecorrente();
            }
        });
    });
}

    abaAtiva = abaId;
    restaurarScrollAba(abaId);
}

function navegarParaAba(abaId) {
    if (abaAtiva) salvarScrollAba(abaAtiva);

    // ✅ Reseta erros de cadastro ao sair da aba cadastros
    if (abaAtiva === 'aba-cadastros' && abaId !== 'aba-cadastros') {
        resetarErrosCadastro();
    }

    document.querySelectorAll('.main-tab-content').forEach(aba => aba.classList.remove('show'));
    document.querySelectorAll('.main-tab-btn').forEach(btn => btn.classList.remove('active'));

    const abaEl = document.getElementById(abaId);
    if (abaEl) {
        void abaEl.offsetWidth; // força reflow para reiniciar animação
        abaEl.classList.add('show');
        abaEl.style.display = ''; // garante que nenhum display inline interfere
    }

    const botao = document.querySelector(`[onclick*="${abaId}"]`);
    if (botao) botao.classList.add('active');

    if (abaId === 'aba-ocorrencias') {
    graficosJaRenderizados = true;
    renderizarGraficosQuandoAbaEstiverPronta();
    }

    if (abaId === 'aba-consumo') {
    inicializarConsumo();

    requestAnimationFrame(() => {
        requestAnimationFrame(() => {
            renderizarConsumo();
            window.dispatchEvent(new Event('resize'));
        });
    });

    setTimeout(() => {
        renderizarConsumo();
        window.dispatchEvent(new Event('resize'));
    }, 180);
}

    abaAtiva = abaId;
    restaurarScrollAba(abaId);
}

function abrirAbaInterna(abaId, botaoClicado) {

    // ── Limpa erros ao trocar de mini-aba ──────────────────────────
    document.querySelectorAll('.sol-field-error').forEach(e => {
        e.textContent = '';
        e.style.display = 'none';
    });
    document.querySelectorAll('.sol-input.input-error').forEach(i => {
        i.classList.remove('input-error');
    });
    // ───────────────────────────────────────────────────────────────

    const abas = document.querySelectorAll('.tab-content');
    const containerBotoes = botaoClicado.parentElement;
    const botoes = containerBotoes.querySelectorAll('button');

    abas.forEach(aba => {
        aba.style.display = 'none';
        aba.classList.remove('show');
    });
    botoes.forEach(btn => btn.classList.remove('active'));

    const target = document.getElementById(abaId);
    target.style.display = 'block';
    target.classList.add('show');

    if (botaoClicado) botaoClicado.classList.add('active');
}

// TOGGLE TABELAS — abre 1 por vez (accordion)
function toggleTabela(tabelaId) {
    const todasTabelas = ['tabela-chapas', 'tabela-bobinas'];
    const tabela = document.getElementById(tabelaId);
    const estaAberta = tabela.style.display === 'block';

    // Fecha todas primeiro
    todasTabelas.forEach(id => {
        const el = document.getElementById(id);
        if (el) el.style.display = 'none';
    });

    // Se estava fechada, abre ela; se já estava aberta, permanece fechada (toggle)
    if (!estaAberta) tabela.style.display = 'block';
}

// ===== CONTROLE DO MODAL MOTIVO (SUPORTE A MÚLTIPLOS ANEXOS + TIPO DE CONTEXTO) =====
function verMotivo(texto, arquivoUrl, tipo = 'solicitacao') {
    const tituloElement = document.getElementById('tituloMotivo');
    const stripe        = document.getElementById('motivoStripe');
    const iconWrap      = document.getElementById('motivoIconWrap');
    const icone         = document.getElementById('motivoIcone');
    const subtitulo     = document.getElementById('motivoSubtitulo');

    if (tipo === 'rejeicao') {
        tituloElement.textContent = 'Motivo da Reprovação';
        stripe.style.background   = 'linear-gradient(135deg, #dc2626, #b91c1c)';
        iconWrap.style.background = 'rgba(220,38,38,0.1)';
        iconWrap.style.color      = '#dc2626';
        icone.className           = 'fas fa-ban';
        subtitulo.textContent     = 'Solicitação reprovada pelo gerente';
    } else if (tipo === 'aprovacao') {
        tituloElement.textContent = 'Motivo da Aprovação';
        stripe.style.background   = 'linear-gradient(135deg, #16a34a, #15803d)';
        iconWrap.style.background = 'rgba(22,163,74,0.1)';
        iconWrap.style.color      = '#16a34a';
        icone.className           = 'fas fa-circle-check';
        subtitulo.textContent     = 'Solicitação aprovada pelo gerente';
    } else {
        tituloElement.textContent = 'Motivo da Solicitação';
        stripe.style.background   = 'linear-gradient(135deg, #2563eb, #1d4ed8)';
        iconWrap.style.background = 'rgba(37,99,235,0.1)';
        iconWrap.style.color      = '#2563eb';
        icone.className           = 'fas fa-comment-alt';
        subtitulo.textContent     = 'Detalhes informados pelo solicitante';
    }

    // Restante da função permanece igual a partir daqui...
    document.getElementById('conteudoMotivo').textContent = texto || 'Nenhum detalhe informado.'; 

    // 2. Captura os elementos da área de anexo
    const areaAnexo = document.getElementById('area-anexo');
    const containerLink = document.getElementById('link-anexo-container');

    // Limpa o container de links para não acumular botões de cliques anteriores
    containerLink.innerHTML = '';

    // 3. Lógica para exibir múltiplos anexos ou esconder a área
    if (arquivoUrl && arquivoUrl !== "null" && arquivoUrl.trim() !== "") {
        areaAnexo.style.display = 'block'; 

        // Divide a string de URLs em um Array (ex: "url1,url2" -> ["url1", "url2"])
        const listaUrls = arquivoUrl.split(',');

        listaUrls.forEach((url, index) => {
            // Cria um botão para cada link na lista
            const linkHtml = `
                <a href="${url.trim()}" target="_blank" style="
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    gap: 10px;
                    width: 100%;
                    padding: 10px;
                    background-color: #2563eb; 
                    color: white;
                    text-decoration: none;
                    border-radius: 8px;
                    font-weight: 600;
                    margin-bottom: 8px;
                    transition: background 0.2s;
                    font-size: 0.9rem;
                    "onmouseover="this.style.backgroundColor='#1d4ed8'" onmouseout="this.style.backgroundColor='#2563eb'">
                    <i class="fa-solid fa-file-arrow-down"></i> VISUALIZAR ANEXO ${listaUrls.length > 1 ? index + 1 : ''}
                </a>
            `;
            containerLink.innerHTML += linkHtml;
        });
    } else {
        // Se não houver arquivo, esconde a área
        areaAnexo.style.display = 'none';
    }

    // 4. Abre o modal
    document.getElementById('modalMotivo').classList.add('open');
}

function fecharMotivo() {
    document.getElementById('modalMotivo').classList.remove('open');
}

// Fechar ao clicar fora (mantido original)
document.getElementById('modalMotivo').addEventListener('click', function(e) {
    if (e.target === this) {
        fecharMotivo();
    }
});

// Função auxiliar: exibe toast flutuante sem depender de IDs no HTML
function exibirToastCadastro(mensagem, tipo = 'erro') {
    const cor = tipo === 'sucesso' ? '#27ae60' : '#e74c3c';
    const toast = document.createElement('div');

    const header = document.querySelector('header');
    const headerHeight = header ? header.offsetHeight : 60;
    const topPos = Math.round((headerHeight) / 2); // 40px = altura estimada do toast

    toast.style.cssText = `
        position: fixed;
        top: ${topPos}px;
        left: 0;
        right: 0;
        margin: 0 auto;
        width: fit-content;
        max-width: 90%;
        z-index: 99999;
        background: ${cor};
        color: #fff;
        border-radius: 10px;
        padding: 12px 24px;
        font-family: Inter, sans-serif;
        font-size: 0.88rem;
        font-weight: 500;
        white-space: nowrap;
        box-shadow: 0 8px 24px rgba(0,0,0,0.35);
        animation: fadeSlideUp 0.4s ease both;
    `;
    toast.textContent = mensagem;
    document.body.appendChild(toast);
    setTimeout(() => toast.remove(), 3500);
}

// ===== VERIFICAR DUPLICIDADE =====
async function codigoJaExiste(tabela, codigo) {
    const tabelasPermitidas = new Set([
        'chapas',
        'bobinas'
    ]);

    if (!tabelasPermitidas.has(tabela)) {
        throw new Error(
            'Tabela inválida para consulta de código.'
        );
    }

    const resultado = await apiJson(
        `/api/${tabela}/existe?codigo=${
            encodeURIComponent(codigo)
        }`
    );

    return resultado.existe === true;
}

// ===== ADICIONAR CHAPA =====
async function adicionarChapa() {
    if (!gerenteLogado) {
        exibirToastCadastro(
            'Apenas administradores podem cadastrar chapas.',
            'erro'
        );
        return;
    }

    const codigo = document
        .getElementById('chapaCodigo')
        ?.value.trim();

    const material = document
        .getElementById('chapaMaterial')
        ?.value.trim();

    const bitola = Number(
        document.getElementById('chapaBitola')?.value
    );

    const largura = Number(
        document.getElementById('chapaLargura')?.value
    );

    const comprimento = Number(
        document.getElementById(
            'chapaComprimento'
        )?.value
    );

    if (
        !codigo ||
        !material ||
        !Number.isFinite(bitola) ||
        bitola <= 0 ||
        !Number.isInteger(largura) ||
        largura <= 0 ||
        !Number.isInteger(comprimento) ||
        comprimento <= 0
    ) {
        exibirToastCadastro(
            'Preencha todos os campos corretamente.',
            'erro'
        );
        return;
    }

    const botao =
        document.getElementById('btnAdicionarChapa');

    if (botao) {
        botao.classList.add('loading');
        botao.disabled = true;
    }

    try {
        await apiJson('/api/chapas', {
            method: 'POST',
            body: JSON.stringify({
                codigo,
                material,
                bitola,
                largura,
                comprimento
            })
        });

        [
            'chapaCodigo',
            'chapaMaterial',
            'chapaBitola',
            'chapaLargura',
            'chapaComprimento'
        ].forEach((id) => {
            const elemento =
                document.getElementById(id);

            if (elemento) {
                elemento.value = '';
                elemento.classList.remove(
                    'input-error'
                );
            }
        });

        exibirToastCadastro(
            'Chapa adicionada com sucesso.',
            'sucesso'
        );

        await carregarDados();
    } catch (error) {
        console.error(
            'Erro ao cadastrar chapa:',
            error
        );

        exibirToastCadastro(
            error.message ||
                'Não foi possível cadastrar a chapa.',
            'erro'
        );
    } finally {
        if (botao) {
            botao.classList.remove('loading');
            botao.disabled = false;
        }
    }
}

// ===== ADICIONAR BOBINA =====
async function adicionarBobina() {
    if (!gerenteLogado) {
        exibirToastCadastro(
            'Apenas administradores podem cadastrar bobinas.',
            'erro'
        );
        return;
    }

    const codigo = document
        .getElementById('bobinaCodigo')
        ?.value.trim();

    const material = document
        .getElementById('bobinaMaterial')
        ?.value.trim();

    const bitola = normalizarBitolaParaNumero(
        document.getElementById('bobinaBitola')?.value
    );

    const largura = Number(
        document.getElementById('bobinaLargura')?.value
    );

    if (
        !codigo ||
        !material ||
        !Number.isFinite(bitola) ||
        bitola <= 0 ||
        !Number.isInteger(largura) ||
        largura <= 0
    ) {
        exibirToastCadastro(
            'Preencha todos os campos corretamente.',
            'erro'
        );
        return;
    }

    const botao =
        document.getElementById('btnAdicionarBobina');

    if (botao) {
        botao.classList.add('loading');
        botao.disabled = true;
    }

    try {
        await apiJson('/api/bobinas', {
            method: 'POST',
            body: JSON.stringify({
                codigo,
                material,
                bitola,
                largura
            })
        });

        [
            'bobinaCodigo',
            'bobinaMaterial',
            'bobinaBitola',
            'bobinaLargura'
        ].forEach((id) => {
            const elemento =
                document.getElementById(id);

            if (elemento) {
                elemento.value = '';
                elemento.classList.remove(
                    'input-error'
                );
            }
        });

        exibirToastCadastro(
            'Bobina adicionada com sucesso.',
            'sucesso'
        );

        await carregarDados();
    } catch (error) {
        console.error(
            'Erro ao cadastrar bobina:',
            error
        );

        exibirToastCadastro(
            error.message ||
                'Não foi possível cadastrar a bobina.',
            'erro'
        );
    } finally {
        if (botao) {
            botao.classList.remove('loading');
            botao.disabled = false;
        }
    }
}

// ===== CARREGAR DADOS =====
async function carregarDados() {
    try {
        const [chapas, bobinas] = await Promise.all([
            apiJson('/api/chapas'),
            apiJson('/api/bobinas')
        ]);

        let usuarios = [];
        let solicitacoes = [];

        try {
            const rotaSolicitacoes =
                obterTokenLocal()
                    ? '/api/solicitacoes'
                    : '/api/public/ocorrencias';

            solicitacoes =
                await apiJson(rotaSolicitacoes);
        } catch (error) {
            console.error(
                'Erro ao carregar solicitacoes:',
                error
            );
        }

        if (obterTokenLocal() && gerenteLogado) {
            try {
                usuarios =
                    await apiJson('/api/usuarios');
            } catch (error) {
                console.error(
                    'Erro ao carregar usuarios administrativos:',
                    error
                );
            }
        }

        chapasOriginais =
            Array.isArray(chapas) ? chapas : [];

        bobinasOriginais =
            Array.isArray(bobinas) ? bobinas : [];

        solicitacoesOriginais =
            Array.isArray(solicitacoes)
                ? solicitacoes
                : [];

        usuariosOriginais =
            Array.isArray(usuarios)
                ? usuarios
                : [];

        inicializarGraficosUmaVez();

        const countChapas = document.getElementById('countChapas');
        const countBobinas = document.getElementById('countBobinas');
        const countUsuarios = document.getElementById('countUsuarios');

        if (countChapas) countChapas.textContent = chapasOriginais.length;
        if (countBobinas) countBobinas.textContent = bobinasOriginais.length;

        if (countUsuarios) {
            countUsuarios.textContent =
                Array.isArray(usuarios) ? usuarios.length : 0;
        }

        filtrarTabelaChapas();
        filtrarTabelaBobinas();
        filtrarTabelaHistorico();
        popularFiltrosHistorico();
        carregarTabelasUsuarios(usuariosOriginais);
        preencherAnosVolume();
    } catch (error) {
        console.error('Erro ao carregar dados:', error);
    }
}

// ========================================
// CARREGAR TABELA CHAPAS
// ========================================
function carregarTabelasChapas(chapas) {
    const tbodyBotao = document.getElementById('tabelaChapasBotao');
    if (!tbodyBotao) return;

    chapasOriginais = chapas || [];

    if (!Array.isArray(chapas) || chapas.length === 0) {
        tbodyBotao.innerHTML = `<tr><td colspan="5" style="text-align: center; color: #999;">Nenhuma chapa cadastrada</td></tr>`;
        return;
    }

    const htmlBotao = chapasOriginais.map(c => `
        <tr>
            <td><strong>${c.codigo}</strong></td>
            <td>${c.material}</td>
            <td>${c.bitola}</td>
            <td>${c.largura}</td>
            <td>${c.comprimento}</td>
        </tr>
    `).join('');

    tbodyBotao.innerHTML = htmlBotao;
}

// ========================================
// CARREGAR TABELA BOBINAS (OTIMIZADO)
// ========================================
function carregarTabelasBobinas(bobinas) {
    const tbodyBotao = document.getElementById('tabelaBobinasBotao');
    if (!tbodyBotao) return;

    bobinasOriginais = bobinas || [];

    tbodyBotao.innerHTML = '';

    if (!Array.isArray(bobinas) || bobinas.length === 0) {
        tbodyBotao.innerHTML = `<tr><td colspan="4" style="text-align: center; color: #999;">Nenhuma bobina cadastrada</td></tr>`;
        return;
    }

    const fragment = document.createDocumentFragment();

    bobinasOriginais.forEach(b => {
        const tr = document.createElement('tr');
        tr.innerHTML = `
            <td><strong>${b.codigo || 'N/A'}</strong></td>
            <td>${b.material || 'N/A'}</td>
            <td>${b.bitola || '0'}</td>
            <td>${b.largura || '0'}</td>
        `;
        fragment.appendChild(tr);
    });

    tbodyBotao.appendChild(fragment);
}

// ========================================
// CARREGAR TABELA USUÁRIOS
// ========================================
function carregarTabelasUsuarios(usuarios) {
    const tbody = document.getElementById(
        'tabelaUsuariosBotao'
    );

    if (!tbody) {
        return;
    }

    usuariosOriginais =
        Array.isArray(usuarios)
            ? usuarios
            : [];

    const podeEditar =
        typeof gerenteLogado !== 'undefined' &&
        gerenteLogado === true;

    if (usuariosOriginais.length === 0) {
        tbody.innerHTML = `
            <tr>
                <td
                    colspan="7"
                    style="
                        padding:20px;
                        text-align:center;
                        color:#64748b;
                    "
                >
                    Nenhum usuário ativo encontrado.
                </td>
            </tr>
        `;

        return;
    }

    const escaparHtml = (valor) =>
        String(valor ?? '')
            .replaceAll('&', '&amp;')
            .replaceAll('<', '&lt;')
            .replaceAll('>', '&gt;')
            .replaceAll('"', '&quot;')
            .replaceAll("'", '&#39;');

    const criarAlternador = (
        usuario,
        id,
        idValido,
        campo,
        rotulo
    ) => `
        <td class="usuario-notificacao-coluna">
            <input
                type="checkbox"
                role="switch"
                aria-label="${rotulo}"
                ${usuario[campo] === true ? 'checked' : ''}
                ${
                    podeEditar && idValido
                        ? ''
                        : 'disabled'
                }
                onchange="atualizarNotificacao(
                    '${idValido ? id : ''}',
                    '${campo}',
                    this.checked
                )"
            >
        </td>
    `;

    tbody.innerHTML = usuariosOriginais
        .map((usuario) => {
            const id = Number(usuario.id);

            const idValido =
                Number.isSafeInteger(id) &&
                id > 0;

            const funcionario = escaparHtml(
                usuario.funcionario ||
                usuario.nome ||
                '-'
            );

            const email = escaparHtml(
                usuario.email || '-'
            );

            const perfil = escaparHtml(
                usuario.perfil || 'Sem perfil'
            );

            const ativo =
                usuario.ativo !== false;

            return `
                <tr>
                    <td style="padding:12px 14px;">
                        <strong>${funcionario}</strong>
                    </td>

                    <td style="padding:12px 14px;">
                        ${email}
                    </td>

                    <td style="padding:12px 14px;">
                        ${perfil}
                    </td>

                    <td style="padding:12px 14px;">
                        <span
                            class="badge ${
                                ativo
                                    ? 'processado'
                                    : 'cancelado'
                            }"
                        >
                            ${ativo ? 'Ativo' : 'Inativo'}
                        </span>
                    </td>

                    ${criarAlternador(
                        usuario,
                        id,
                        idValido,
                        'recebe_nova_solicitacao',
                        'Receber nova solicitação'
                    )}

                    ${criarAlternador(
                        usuario,
                        id,
                        idValido,
                        'recebe_status_solicitacao',
                        'Receber aprovação ou reprovação'
                    )}

                    ${criarAlternador(
                        usuario,
                        id,
                        idValido,
                        'recebe_codigo_criado',
                        'Receber código criado'
                    )}
                </tr>
            `;
        })
        .join('');
}

// ===== BUSCAR USUÁRIOS NO BANCO =====
async function carregarUsuarios() {
    if (!obterTokenLocal()) {
        usuariosOriginais = [];
        carregarTabelasUsuarios(
            usuariosOriginais
        );
        return;
    }

    try {
        const usuarios = await apiJson(
            '/api/usuarios'
        );

        usuariosOriginais =
            Array.isArray(usuarios)
                ? usuarios
                : [];

        carregarTabelasUsuarios(
            usuariosOriginais
        );
    } catch (error) {
        console.error(
            'Erro ao carregar usuários:',
            error
        );

        usuariosOriginais = [];

        carregarTabelasUsuarios(
            usuariosOriginais
        );
    }
}

function aplicarLimitesDeDigitacao() {
    const limitarCodigo = (input, maxCaracteres = 10) => {
        if (!input || input.dataset.limiteDigitacaoAplicado === 'true') return;

        input.dataset.limiteDigitacaoAplicado = 'true';

        input.addEventListener('input', () => {
            input.value = input.value.slice(0, maxCaracteres);
        });
    };

    const limitarInteiro = (input, maxDigitos) => {
        if (!input || input.dataset.limiteDigitacaoAplicado === 'true') return;

        input.dataset.limiteDigitacaoAplicado = 'true';

        input.addEventListener('input', () => {
            input.value = input.value
                .replace(/\D/g, '')
                .slice(0, maxDigitos);
        });
    };

const limitarBitola = (input) => {
    if (!input || input.dataset.limiteDigitacaoAplicado === 'true') return;

    input.dataset.limiteDigitacaoAplicado = 'true';

    input.addEventListener('input', () => {
        let valor = String(input.value || '')
            .replace(',', '.')
            .replace(/[^0-9.]/g, '');

        const partes = valor.split('.');
        const parteInteira = (partes.shift() || '').replace(/\D/g, '').slice(0, 2);
        const parteDecimal = partes.join('').replace(/\D/g, '');

        if (valor.includes('.')) {
            input.value = `${parteInteira}.${parteDecimal}`;
        } else {
            input.value = parteInteira;
        }
    });
};

    limitarBitola(document.getElementById('solBitola'));
    limitarInteiro(document.getElementById('solLargura'), 4);
    limitarInteiro(document.getElementById('solComprimento'), 5);

    limitarCodigo(document.getElementById('chapaCodigo'), 10);
    limitarBitola(document.getElementById('chapaBitola'));
    limitarInteiro(document.getElementById('chapaLargura'), 4);
    limitarInteiro(document.getElementById('chapaComprimento'), 5);

    limitarCodigo(document.getElementById('bobinaCodigo'), 10);
    limitarBitola(document.getElementById('bobinaBitola'));
    limitarInteiro(document.getElementById('bobinaLargura'), 4);
}

function validarCamposSolicitacao() {
    const campos = [
        { id: 'solMaterial',    label: 'Material' },
        { id: 'solBitola',      label: 'Bitola' },
        { id: 'solLargura',     label: 'Largura' },
        { id: 'solComprimento', label: 'Comprimento' },
        { id: 'solMotivo',      label: 'Motivo da solicitação' },
        { id: 'solEmail',       label: 'E-mail' },
        { id: 'solFabrica',     label: 'Fábrica / Unidade' },
    ];

    // Limpa erros anteriores
    campos.forEach(c => {
        const el = document.getElementById(c.id);
        if (!el) return;
        el.classList.remove('input-error');
        const errEl = el.parentElement.querySelector('.sol-field-error');
        if (errEl) errEl.remove();
    });
    const toast = document.getElementById('solToastErro');
    if (toast) toast.classList.remove('show');

    let primeiroCampoComErro = null;

    campos.forEach(c => {
        const el = document.getElementById(c.id);
        if (!el) return;
        const vazio = !el.value || el.value.trim() === '' || el.value === el.querySelector?.('[disabled]')?.value;

        // Para select, verifica se selecionou opção válida
        const invalido = el.tagName === 'SELECT'
            ? (!el.value || el.value === '')
            : (!el.value || el.value.trim() === '');

        if (invalido) {
            el.classList.add('input-error');
            const msg = document.createElement('div');
            msg.className = 'sol-field-error';
            msg.innerHTML = `<i class="fas fa-circle-exclamation"></i> ${c.label} é obrigatório`;
            el.parentElement.appendChild(msg);
            if (!primeiroCampoComErro) primeiroCampoComErro = el;
        }
    });

    if (primeiroCampoComErro) {
        primeiroCampoComErro.focus();
        return false;
    }
    return true;
}

['solMaterial','solBitola','solLargura','solComprimento','solMotivo','solEmail','solFabrica']
  .forEach(id => {
    const el = document.getElementById(id);
    if (!el) return;
    el.addEventListener('input', () => {
      el.classList.remove('input-error');
      const err = el.parentElement.querySelector('.sol-field-error');
      if (err) err.remove();
    });
    el.addEventListener('change', () => {
      el.classList.remove('input-error');
      const err = el.parentElement.querySelector('.sol-field-error');
      if (err) err.remove();
    });
});

async function enviarAnexosSolicitacao(arquivoInput) {
    if (
        !arquivoInput ||
        !arquivoInput.files ||
        arquivoInput.files.length === 0
    ) {
        return [];
    }

    const arquivos = Array.from(
        arquivoInput.files
    );

    if (arquivos.length > 5) {
        throw new Error(
            'São permitidos no máximo 5 anexos.'
        );
    }

    const tiposPermitidos = new Set([
        'application/pdf',
        'image/jpeg',
        'image/png',
        'image/webp'
    ]);

    const limiteBytes = 10 * 1024 * 1024;
    const tokens = [];

    for (const arquivo of arquivos) {
        if (!tiposPermitidos.has(arquivo.type)) {
            throw new Error(
                `Formato não permitido: ${arquivo.name}. ` +
                'Use PDF, JPG, PNG ou WEBP.'
            );
        }

        if (arquivo.size > limiteBytes) {
            throw new Error(
                `O arquivo ${arquivo.name} excede 10 MB.`
            );
        }

        const resposta = await apiFetch(
            '/api/solicitacoes/anexos',
            {
                method: 'POST',
                headers: {
                    'Content-Type': arquivo.type,
                    'X-File-Name':
                        encodeURIComponent(arquivo.name)
                },
                body: arquivo
            }
        );

        const corpo = await resposta
            .json()
            .catch(() => ({}));

        if (!resposta.ok) {
            throw new Error(
                corpo.message ||
                `Erro ao preparar ${arquivo.name}.`
            );
        }

        const token = corpo.arquivo?.token;

        if (!token) {
            throw new Error(
                `O servidor não retornou o identificador de ${arquivo.name}.`
            );
        }

        tokens.push(token);
    }

    return tokens;
}

function normalizarBitolaParaNumero(valor) {
    const texto = String(valor || '')
        .trim()
        .replace(',', '.')
        .replace(/[^0-9.]/g, '');

    const partes = texto.split('.');
    const parteInteira = (partes.shift() || '').replace(/\D/g, '');
    const parteDecimal = partes.join('').replace(/\D/g, '');

    const normalizado = parteDecimal
        ? `${parteInteira}.${parteDecimal}`
        : parteInteira;

    return Number(normalizado);
}

async function analisarSolicitacao() {
    if (!validarCamposSolicitacao()) {
        return;
    }

    const material = document
        .getElementById('solMaterial')
        .value
        .trim();

    const bitola = normalizarBitolaParaNumero(
    	document.getElementById('solBitola').value
    );

    const largura = Number(
        document.getElementById('solLargura').value
    );

    const comprimento = Number(
        document.getElementById(
            'solComprimento'
        ).value
    );

    const motivo = document
        .getElementById('solMotivo')
        .value
        .trim();

    const emailSolicitante = document
        .getElementById('solEmail')
        .value
        .trim()
        .toLowerCase();

    const fabrica = document
        .getElementById('solFabrica')
        .value
        .trim();

    const arquivoInput =
        document.getElementById('solArquivo');

    const emailValido =
        /^[a-zA-Z0-9._%+\-]+@facchini\.com\.br$/
            .test(emailSolicitante);

    if (!emailValido) {
        const emailEl =
            document.getElementById('solEmail');

        if (emailEl) {
            emailEl.classList.add('input-error');
            emailEl.focus();
        }

        mostrarStatusAnalise(
            'Use apenas o seu e-mail @facchini.com.br.',
            'error'
        );

        return;
    }

    if (
        !Number.isFinite(bitola) ||
        bitola <= 0 ||
        !Number.isFinite(largura) ||
        largura <= 0 ||
        !Number.isFinite(comprimento) ||
        comprimento <= 0
    ) {
        mostrarStatusAnalise(
            'Informe dimensões válidas maiores que zero.',
            'error'
        );

        return;
    }

    mostrarLoadingOverlay(
        'Analisando a solicitação...'
    );

    try {
        const anexosTokens =
            await enviarAnexosSolicitacao(
                arquivoInput
            );

        const resultado =
            await criarSolicitacao({
                material,
                bitola,
                largura,
                comprimento,
                motivo,
                emailSolicitante,
                fabrica,
                anexos_tokens: anexosTokens
            });

        const solicitacao = resultado.solicitacao;
        const analise = resultado.analise;

        if (!solicitacao || !analise) {
            throw new Error(
                'Resposta incompleta recebida do servidor.'
            );
        }

let mensagemResultado = analise.mensagem || 'Sua solicitação foi registrada com sucesso.';

if (analise.tipo === 'solicitacao_existente') {
    const numeroSolicitacaoAnterior = analise.numero_solicitacao || solicitacao.numero_solicitacao || 'N/A';
    const statusAtual = analise.status_atual || solicitacao.status || 'Pendente';

    mensagemResultado = [
        'Identificamos uma solicitação anterior com as mesmas características informadas.',
        `Número da solicitação relacionada: ${numeroSolicitacaoAnterior}.`,
        `Status atual da solicitação: ${statusAtual}.`,
        'No momento, não é necessário abrir uma nova solicitação para este item.'
    ].join('<br>');
} else if (analise.tipo === 'existente' && analise.codigo_chapa) {
    mensagemResultado = [
        'A análise foi concluída com sucesso.',
        `Já existe um código de chapa compatível disponível para atendimento: ${analise.codigo_chapa}.`,
        'Não será necessária a abertura de processo de fabricação ou compra para este caso.'
    ].join('<br>');
} else if (analise.tipo === 'fabricar' && analise.codigo_bobina) {
    mensagemResultado = [
        'Sua solicitação foi registrada e classificada para atendimento interno.',
        `Foi identificada bobina compatível para fabricação: ${analise.codigo_bobina}.`,
        'O material poderá seguir para processamento interno conforme as dimensões solicitadas.'
    ].join('<br>');
} else if (analise.tipo === 'comprar') {
    mensagemResultado = [
        'Sua solicitação foi registrada e encaminhada para análise de suprimentos.',
        'No momento, não foi identificado material compatível disponível para atendimento interno.',
        'Será necessário prosseguir com solicitação de compra para este item.'
    ].join('<br>');
}

        esconderLoadingOverlay();

        mostrarResultado(
            analise.tipo,
            analise.titulo,
            mensagemResultado,
            {
                material,
                bitola,
                largura,
                comprimento
            }
        );

        console.info(
            'Solicitação criada:',
            solicitacao.numero_solicitacao
        );

        finalizarProcesso();
    } catch (error) {
        console.error(
            'Erro ao criar solicitação:',
            error
        );

        esconderLoadingOverlay();

        const mensagemOriginal = String(
            error?.message || ''
        ).trim();

        const mensagemNormalizada =
            mensagemOriginal.toLowerCase();

        const mensagemUsuario =
            mensagemNormalizada.includes(
                'já existe uma solicitação pendente com essas dimensões'
            )
                ? '⚠️ Uma chapa com essas dimensões já foi solicitada em data anterior.'
                : `Erro ao analisar: ${mensagemOriginal}`;

        mostrarStatusAnalise(
            mensagemUsuario,
            'error'
        );
    }
}

// Função auxiliar para limpar e atualizar tudo ao final
function finalizarProcesso() {
    setTimeout(() => {
        carregarDados(); // Atualiza a tabela — gráficos NÃO são renderizados aqui
    }, 1000);
}

// ===== CRIAR SOLICITAÇÃO NO BANCO (ATUALIZADO) =====
async function criarSolicitacao(dados) {
    return apiJson(
        '/api/solicitacoes',
        {
            method: 'POST',
            body: JSON.stringify({
                material: dados.material,
                bitola: dados.bitola,
                largura: dados.largura,
                comprimento: dados.comprimento,
                email_solicitante:
                    dados.emailSolicitante,
                motivo: dados.motivo,
                fabrica: dados.fabrica,
                anexos_tokens:
                    dados.anexos_tokens || []
            })
        }
    );
}

let exclusaoSolicitacaoEmAndamento = false;

function mostrarErroModalExclusaoSolicitacao(
    mensagem = ''
) {
    const elemento = document.getElementById(
        'modalExcluirSolicitacaoErro'
    );

    if (!elemento) {
        return;
    }

    elemento.textContent = mensagem;
    elemento.style.display = mensagem
        ? 'block'
        : 'none';
}

function abrirModalExclusaoSolicitacao() {
    if (!gerenteLogado) {
        exibirToastCadastro(
            'Apenas administradores podem excluir solicitações.',
            'erro'
        );
        return;
    }

    const modal = document.getElementById(
        'modalExcluirSolicitacao'
    );

    const input = document.getElementById(
        'numeroSolicitacaoExclusao'
    );

    if (!modal || !input) {
        exibirToastCadastro(
            'Não foi possível abrir a janela de exclusão.',
            'erro'
        );
        return;
    }

    exclusaoSolicitacaoEmAndamento = false;

    input.value = '';

    mostrarErroModalExclusaoSolicitacao('');

    modal.classList.add('active');
    modal.style.display = 'flex';
    modal.style.opacity = '1';
    modal.style.visibility = 'visible';
    modal.style.pointerEvents = 'auto';

    setTimeout(() => {
        input.focus();
    }, 100);
}

function fecharModalExclusaoSolicitacao() {
    if (exclusaoSolicitacaoEmAndamento) {
        return;
    }

    const modal = document.getElementById(
        'modalExcluirSolicitacao'
    );

    if (!modal) {
        return;
    }

    modal.classList.remove('active');
    modal.style.display = 'none';
    modal.style.opacity = '0';
    modal.style.visibility = 'hidden';
    modal.style.pointerEvents = 'none';

    mostrarErroModalExclusaoSolicitacao('');
}

async function confirmarExclusaoSolicitacao() {
    if (exclusaoSolicitacaoEmAndamento) {
        return;
    }

    if (!gerenteLogado) {
        fecharModalExclusaoSolicitacao();

        exibirToastCadastro(
            'Apenas administradores podem excluir solicitações.',
            'erro'
        );
        return;
    }

    const input = document.getElementById(
        'numeroSolicitacaoExclusao'
    );

    const botao = document.getElementById(
        'btnConfirmarExclusaoSolicitacao'
    );

    const numero = String(
        input?.value || ''
    )
        .trim()
        .toUpperCase();

    if (!/^CHAPA-[0-9]+$/.test(numero)) {
        mostrarErroModalExclusaoSolicitacao(
            'Informe um número válido, por exemplo CHAPA-100.'
        );

        input?.focus();
        return;
    }

    exclusaoSolicitacaoEmAndamento = true;

    mostrarErroModalExclusaoSolicitacao('');

    if (botao) {
        botao.disabled = true;
        botao.innerHTML =
            '<i class="fa-solid fa-spinner fa-spin"></i> Excluindo...';
    }

    let exclusaoConcluida = false;

    try {
        const resultado = await apiJson(
            `/api/solicitacoes/excluir/${
                encodeURIComponent(numero)
            }`,
            {
                method: 'DELETE'
            }
        );

        exclusaoConcluida = true;

        exibirToastCadastro(
            resultado.message ||
            'Solicitação excluída com sucesso.',
            'sucesso'
        );

        await carregarDados();
    } catch (error) {
        console.error(
            'Erro ao excluir solicitação:',
            error
        );

        const mensagem =
            error.message ||
            'Não foi possível excluir a solicitação.';

        mostrarErroModalExclusaoSolicitacao(
            mensagem
        );

        exibirToastCadastro(
            mensagem,
            'erro'
        );
    } finally {
        exclusaoSolicitacaoEmAndamento = false;

        if (botao) {
            botao.disabled = false;
            botao.innerHTML =
                '<i class="fa-solid fa-trash-can"></i> ' +
                'Excluir definitivamente';
        }

        if (exclusaoConcluida) {
            fecharModalExclusaoSolicitacao();
        }
    }
}

function filtrarTabelaHistorico() {
    const tbody = document.getElementById('tabelaSolicitacoes');
    if (!tbody) return;

    if (!solicitacoesOriginais || solicitacoesOriginais.length === 0) {
        tbody.innerHTML = '<tr><td colspan="10" style="text-align:center; padding: 20px;">Carregando dados...</td></tr>';
        return;
    }

    // Captura dos inputs
    const inputsHeader = document.querySelectorAll('#filtros-historico input');
    const fNumero = inputsHeader[0]?.value.toLowerCase() || '';
    const fData   = inputsHeader[1]?.value.toLowerCase() || '';
    const fMotivo = inputsHeader[2]?.value.toLowerCase() || ''; 

    // Captura dos Selects (IDs corrigidos para bater com o HTML acima)
    const fMaterial    = document.getElementById('filtroMat')?.value.toLowerCase() || '';
    const fDimensoes   = document.getElementById('filtroDim')?.value.toLowerCase() || '';
    const fSolicitante = document.getElementById('filtroSol')?.value.toLowerCase() || '';
    const fDecisao     = document.getElementById('filtroDec')?.value.toLowerCase() || '';
    const fStatus      = document.getElementById('filtroStat')?.value.toLowerCase() || '';
    
    // Novos Filtros
    const fAcao   = document.getElementById('filtroAcao')?.value.toLowerCase() || '';
    const fCodigo = document.getElementById('filtroCodigo')?.value.toLowerCase() || '';

    const dadosFiltrados = solicitacoesOriginais.filter(s => {
        // Normalização dos dados da linha
        const valNumero = (s.numero_solicitacao || '').toString().toLowerCase();
        const valData   = s.criado_em ? new Date(s.criado_em).toLocaleString('pt-BR').toLowerCase() : '';
        const valMat    = (s.material || '').toLowerCase();
        const valDim    = `${s.bitola} mm x ${s.largura} mm x ${s.comprimento} mm`.toLowerCase();
        const valSol    = (s.email_solicitante || '').toLowerCase();
        const valMotivo = (s.motivo || '').toLowerCase();
        const valDec    = (s.decisao || '').toLowerCase();
        const valStat   = (s.status || 'Pendente').toLowerCase();

        // Lógica para Status/Ação
        const stNormalizado = (s.status || 'pendente').toLowerCase();
        const jaDecidido = stNormalizado === 'aprovado' || stNormalizado === 'reprovado';

        // ==========================
        // LÓGICA FILTRO AÇÃO
        // ==========================
        // Se fAcao for "pendente", só mostra se NÃO for decidido.
        // Se fAcao for "decidido", só mostra se JÁ for decidido.
        const filtroAcaoOk =
            !fAcao ||
            (fAcao === 'pendente' && !jaDecidido) ||
            (fAcao === 'decidido' && jaDecidido);

        // ==========================
        // LÓGICA FILTRO CÓDIGO
        // ==========================
        // Considera que tem código se existir e não for apenas espaços vazios
        const possuiCodigo = s.codigo_criado && s.codigo_criado.trim().length > 0;

        const filtroCodigoOk =
            !fCodigo ||
            (fCodigo === 'com' && possuiCodigo) ||
            (fCodigo === 'sem' && !possuiCodigo);

        // Retorno final com todos os && (Correção aqui)
        return valNumero.includes(fNumero) &&
               valData.includes(fData) &&
               (!fMaterial || valMat === fMaterial) &&
               (!fDimensoes || valDim === fDimensoes) &&
               (!fSolicitante || valSol === fSolicitante) &&
               valMotivo.includes(fMotivo) &&
               (!fDecisao || valDec === fDecisao) &&
               (!fStatus || valStat === fStatus) &&  // <--- Faltava este && no seu código original
               filtroAcaoOk &&
               filtroCodigoOk;
    });

    // Renderização (Mantida igual a sua, apenas formatada)
    if (dadosFiltrados.length === 0) {
        tbody.innerHTML = '<tr><td colspan="10" style="text-align:center; padding: 20px;">Nenhum resultado encontrado.</td></tr>';
        return;
    }

    tbody.innerHTML = dadosFiltrados.map(s => {
        const stNormalizado = (s.status || 'Pendente').toString().trim().toLowerCase();
        const jaDecidido = (stNormalizado === 'aprovado' || stNormalizado === 'reprovado');
        const motivoSoli = (s.motivo || '').replace(/'/g, "&apos;").replace(/"/g, "&quot;");
        const urlArq = s.arquivo_url || '';

        // Coluna Código Novo
        let htmlCodigo = '';
        if (stNormalizado === 'aprovado') {
            if (s.codigo_criado) {
                htmlCodigo = `<strong style="color:#15803d;">${s.codigo_criado}</strong>`;
            } else {
                htmlCodigo = `
                    <button class="btn-small"
                        onclick="abrirModalCodigoNovo('${s.id}', '${s.email_solicitante}')">
                        ➕ Adicionar Código Novo
                    </button>
                `;
            }
        } else {
            htmlCodigo = '---';
        }

        // Coluna Ação
        let htmlAcao = '';

if (!jaDecidido) {
    htmlAcao = `
        <div
            style="
                display:grid;
                grid-template-columns:1fr 1fr;
                gap:6px;
                align-items:center;
                width:100%;
                min-width:170px;
            "
        >
            <button
                class="btn-check"
                onclick="mudarStatusSolicitacao(${s.id}, 'Aprovado')"
                style="
                    background-color:#27ae60;
                    width:100%;
                    display:flex;
                    align-items:center;
                    justify-content:center;
                    text-align:center;
                    white-space:nowrap;
                ">
                Aprovar
            </button>

            <button
                class="btn-check"
                onclick="mudarStatusSolicitacao(${s.id}, 'Reprovado')"
                style="
                    background-color:#e74c3c;
                    width:100%;
                    display:flex;
                    align-items:center;
                    justify-content:center;
                    text-align:center;
                    white-space:nowrap;
                ">
                Reprovar
            </button>
        </div>
    `;
} else {
    const campoMotivo = stNormalizado === 'reprovado' ? 'motivorejeicao' : 'motivoaprovacao';
    const tipo = stNormalizado === 'reprovado' ? 'rejeicao' : 'aprovacao';
    const cor = stNormalizado === 'reprovado' ? '#e74c3c' : '#27ae60';

    if (s[campoMotivo]) {
        const mot = s[campoMotivo].replace(/&quot;/g, '"').replace(/&#39;/g, "'");
        htmlAcao = `<button class="btn-small" onclick="verMotivo(\`${mot}\`, '', '${tipo}')" style="color: ${cor}; font-weight: bold;"><i class="fas fa-eye"></i> Motivo</button>`;
    } else {
        htmlAcao = `<span style="color: ${cor}; font-weight: bold;">${stNormalizado === 'aprovado' ? '✔' : '✖'}</span>`;
    }
}

        // Decisão Colorida
        let corDec = '#f1c40f'; 
        let icoDec = '⚙️';
        const d = (s.decisao || '').toUpperCase();
        if (d.includes('COMPRAR')) { corDec = '#e74c3c'; icoDec = '📦'; }
        else if (d.includes('FABRICAR')) { corDec = '#f1c40f'; icoDec = '🏭'; }
        else if (d.includes('EXISTENTE')) { corDec = '#2ecc71'; icoDec = '✅'; }

        return `
          <tr>
            <td><strong>${s.numero_solicitacao || '---'}</strong></td>
<td style="text-align:center; vertical-align:middle; white-space:normal; line-height:1.15;">
    ${s.criado_em ? (() => {
        const data = new Date(s.criado_em);
        return `<span style="display:block; text-align:center;">${data.toLocaleDateString('pt-BR')}</span>
                <span style="display:block; text-align:center;">${data.toLocaleTimeString('pt-BR')}</span>`;
    })() : '---'}
</td>
            <td>${s.material || '---'}</td>
            <td>${s.bitola} mm x ${s.largura} mm x ${s.comprimento} mm</td>
            <td>
                <span style="display:block; font-weight:500;">${s.email_solicitante || '---'}</span>
                ${s.fabrica ? `<span style="display:block; font-size:0.75rem; color:var(--text-muted); margin-top:2px;">
                    <i class="fas fa-industry" style="font-size:0.65rem;"></i> ${s.fabrica}
                </span>` : ''}
            </td>
            <td><button class="btn-small btn-texto-azul" onclick="verMotivo('${motivoSoli}', '${urlArq}')"><i class="fas fa-eye"></i> Solicitação</button></td>
            <td style="color: ${corDec}; font-weight: bold;">${icoDec} ${s.decisao || '---'}</td>
            <td><span class="badge ${stNormalizado === 'aprovado' ? 'processado' : (stNormalizado === 'reprovado' ? 'reprovado' : 'pendente')}">${s.status || 'Pendente'}</span></td>
            <td>${htmlAcao}</td>
            <td>${htmlCodigo}</td>
          </tr>`;
    }).join('');
}

function formatarDataHora() {
    const agora = new Date();
    return agora.toLocaleString('pt-BR', {
        day: '2-digit', month: '2-digit', year: 'numeric',
        hour: '2-digit', minute: '2-digit', second: '2-digit'
    });
}

function getDecisaoIcon(decisao) {
    const icons = {
        'Código Existente': '✅',
        'Fabricar': '🏭',
        'Comprar': '📦'
    };
    return icons[decisao] || '📋';
}

function mostrarResultado(tipo, titulo, mensagem, dadosChapa) {
    const config = {
        comprar: {
            icon: 'fa-cart-shopping',
            cor: '#e74c3c',
            badgeBg: 'rgba(231,76,60,0.12)',
            border: 'rgba(231,76,60,0.25)',
            bg: 'rgba(231,76,60,0.04)',
            label: 'Pedido de compra necessário'
        },
        fabricar: {
            icon: 'fa-industry',
            cor: '#d97706',
            badgeBg: 'rgba(245,158,11,0.12)',
            border: 'rgba(245,158,11,0.25)',
            bg: 'rgba(245,158,11,0.04)',
            label: 'Produção interna viável'
        },
        existente: {
            icon: 'fa-circle-check',
            cor: '#16a34a',
            badgeBg: 'rgba(34,197,94,0.12)',
            border: 'rgba(34,197,94,0.25)',
            bg: 'rgba(34,197,94,0.04)',
            label: 'Código já cadastrado'
        },
        solicitacao_existente: {
            icon: 'fa-clock-rotate-left',
            cor: '#2563eb',
            badgeBg: 'rgba(37,99,235,0.12)',
            border: 'rgba(37,99,235,0.25)',
            bg: 'rgba(37,99,235,0.04)',
            label: 'Solicitação já registrada'
        }
    };

    const c = config[tipo] || config.comprar;

    const textoLabelNormalizado = String(c.label || '')
        .trim()
        .toLowerCase()
        .replace(/\.$/, '');

    const linhas = String(mensagem || '')
        .replace(/<br\s*\/?>/gi, '\n')
        .replace(/<[^>]+>/g, '')
        .split('\n')
        .map(l => l.trim())
        .filter(Boolean)
        .filter(linha => {
            const linhaNormalizada = String(linha)
                .trim()
                .toLowerCase()
                .replace(/\.$/, '');
            return linhaNormalizada !== textoLabelNormalizado;
        });

    abrirResultadoModal({
        tipo,
        titulo: titulo || 'Resultado da análise',
        mensagem: linhas.join('\n'),
        dadosChapa: dadosChapa || null,
        configVisual: c
    });

    mostrarStatusAnalise('', '');
}

        function mostrarStatusAnalise(mensagem, tipo) {
            const statusMsg = document.getElementById('statusAnalise');
            if (!statusMsg) return; // ← protege contra null

            statusMsg.className = 'status-msg ' + tipo;

            if (!tipo) {
                statusMsg.classList.remove('show');
                return;
            }

            statusMsg.classList.add('show');

            if (tipo === 'loading') {
                statusMsg.innerHTML = `<span class="spinner"></span>${mensagem}`;
            } else {
                statusMsg.textContent = mensagem;
            }

            if (tipo !== 'loading') {
                setTimeout(() => statusMsg.classList.remove('show'), 8000);
            }
        }

        function mostrarStatusChapa(mensagem, tipo) {
            const statusMsg = document.getElementById('statusChapa');
            statusMsg.className = `status-msg ${tipo}`;
            statusMsg.classList.add('show');
            
            if (tipo === 'loading') {
                statusMsg.innerHTML = `<span class="spinner"></span>${mensagem}`;
            } else {
                statusMsg.textContent = mensagem;
            }
            
            if (tipo !== 'loading') {
                setTimeout(() => statusMsg.classList.remove('show'), 5000);
            }
        }

        function mostrarStatusBobina(mensagem, tipo) {
            const statusMsg = document.getElementById('statusBobina');
            statusMsg.className = `status-msg ${tipo}`;
            statusMsg.classList.add('show');
            
            if (tipo === 'loading') {
                statusMsg.innerHTML = `<span class="spinner"></span>${mensagem}`;
            } else {
                statusMsg.textContent = mensagem;
            }
            
            if (tipo !== 'loading') {
                setTimeout(() => statusMsg.classList.remove('show'), 5000);
            }
        }

async function atualizarNotificacao(
    userId,
    campo,
    valor
) {
    if (!gerenteLogado) {
        exibirToastCadastro(
            'Apenas administradores podem alterar esta configuração.',
            'erro'
        );

        await carregarDados();
        return;
    }

    const camposPermitidos = new Set([
        'recebe_nova_solicitacao',
        'recebe_status_solicitacao',
        'recebe_codigo_criado'
    ]);

    const id = Number(userId);

    if (
        !Number.isSafeInteger(id) ||
        id <= 0 ||
        !camposPermitidos.has(campo)
    ) {
        exibirToastCadastro(
            'Configuração de usuário inválida.',
            'erro'
        );

        await carregarDados();
        return;
    }

    try {
        const resultado = await apiJson(
            `/api/usuarios/${id}/notificacao`,
            {
                method: 'PATCH',
                body: JSON.stringify({
                    campo,
                    valor: valor === true
                })
            }
        );

        const usuarioAtualizado =
            resultado.usuario;

        if (usuarioAtualizado) {
            const indice =
                usuariosOriginais.findIndex(
                    (item) =>
                        String(item.id) ===
                        String(id)
                );

            if (indice !== -1) {
                usuariosOriginais[indice] = {
                    ...usuariosOriginais[indice],
                    ...usuarioAtualizado
                };
            }
        }

        exibirToastCadastro(
            resultado.message ||
            'Preferência atualizada.',
            'sucesso'
        );
    } catch (error) {
        console.error(
            'Erro ao atualizar notificação:',
            error
        );

        exibirToastCadastro(
            error.message ||
                'Não foi possível atualizar a preferência.',
            'erro'
        );

        await carregarDados();
    }
}

function filtrarTabelaChapas() {
    const dados = Array.isArray(chapasOriginais) ? chapasOriginais : [];

    const codigo      = document.getElementById('filtroChapasCodigo')?.value.toLowerCase() || '';
    const material    = document.getElementById('filtroChapasMaterial')?.value || '';
    const bitola      = document.getElementById('filtroChapasBitola')?.value || '';
    const largura     = document.getElementById('filtroChapasLargura')?.value || '';
    const comprimento = document.getElementById('filtroChapasComprimento')?.value || '';

    const chapasFiltradas = dados.filter(c => {
        if (codigo      && !c.codigo?.toLowerCase().includes(codigo))               return false;
        if (material    && c.material !== material)                                  return false;
        if (bitola      && parseFloat(c.bitola)      !== parseFloat(bitola))        return false;
        if (largura     && parseFloat(c.largura)     !== parseFloat(largura))       return false;
        if (comprimento && parseFloat(c.comprimento) !== parseFloat(comprimento))   return false;
        return true;
    });

    const tbody = document.getElementById('tabelaChapasBotao');
    if (!tbody) return;

    if (chapasFiltradas.length === 0) {
        tbody.innerHTML = '<tr><td colspan="6" style="text-align:center; color:#999;">Nenhuma chapa encontrada</td></tr>';
    } else {
        tbody.innerHTML = chapasFiltradas.map(c => `
    <tr>
        <td style="text-align:center;"><strong>${c.codigo}</strong></td>
        <td style="text-align:center;">${c.material || '-'}</td>
        <td style="text-align:center;">${c.bitola || '-'}</td>
        <td style="text-align:center;">${c.largura || '-'}</td>
        <td style="text-align:center;">${c.comprimento || '-'}</td>
        ${gerenteLogado ? `
        <td style="text-align:center;">
            <div style="display:flex; gap:6px; justify-content:center;">
                <button class="btn-edit-chapa" onclick="abrirModalEditarChapa(${c.id})" title="Editar">
                    <i class="fas fa-edit"></i>
                </button>
                <button class="btn-delete" onclick="deletarItem('chapas', ${c.id})" title="Excluir">
                    <i class="fas fa-trash"></i>
                </button>
            </div>
        </td>` : `<td style="text-align:center; color:var(--text-faint); font-size:1rem; letter-spacing:2px;">—</td>`}
    </tr>
`).join('');
    }
}

// ========================================
// FILTRAR TABELA BOBINAS (ATUALIZADA COM EXCLUSÃO)
// ========================================
function filtrarTabelaBobinas() {
    const dados = Array.isArray(bobinasOriginais) ? bobinasOriginais : [];

    const codigo   = document.getElementById('filtroBobinasCodigo')?.value.toLowerCase() || '';
    const material = document.getElementById('filtroBobinasMaterial')?.value || '';
    const bitola   = document.getElementById('filtroBobinasBitola')?.value || '';
    const largura  = document.getElementById('filtroBobinasLargura')?.value || '';

    const bobinasFiltradas = dados.filter(b => {
        if (codigo   && !b.codigo?.toLowerCase().includes(codigo))      return false;
        if (material && b.material !== material)                         return false;
        if (bitola   && parseFloat(b.bitola)  !== parseFloat(bitola))   return false;
        if (largura  && parseFloat(b.largura) !== parseFloat(largura))  return false;
        return true;
    });

    const tbody = document.getElementById('tabelaBobinasBotao');
    if (!tbody) return;

    if (bobinasFiltradas.length === 0) {
        tbody.innerHTML = '<tr><td colspan="5" style="text-align:center; color:#999;">Nenhuma bobina encontrada</td></tr>';
    } else {
        tbody.innerHTML = bobinasFiltradas.map(b => `
    <tr>
        <td style="text-align:center;"><strong>${b.codigo || 'N/A'}</strong></td>
        <td style="text-align:center;">${b.material || 'N/A'}</td>
        <td style="text-align:center;">${b.bitola || '-'}</td>
        <td style="text-align:center;">${b.largura || '-'}</td>
        ${gerenteLogado ? `
        <td style="text-align:center;">
            <div style="display:flex; gap:6px; justify-content:center;">
                <button class="btn-edit-chapa" onclick="abrirModalEditarBobina(${b.id})" title="Editar">
                    <i class="fas fa-edit"></i>
                </button>
                <button class="btn-delete" onclick="deletarItem('bobinas', ${b.id})" title="Excluir">
                    <i class="fas fa-trash"></i>
                </button>
            </div>
        </td>` : `<td style="text-align:center; color:var(--text-faint); font-size:1rem; letter-spacing:2px;">—</td>`}
    </tr>
`).join('');
    }
}

// ===== 4. MUDAR STATUS (MODAL PARA REJEIÇÃO E APROVAÇÃO) =====
async function mudarStatusSolicitacao(id, novoStatus) {
    if (novoStatus === 'Aprovado') {
        abrirModalAprovacao(id);
        return;
    }

    if (novoStatus === 'Reprovado' || novoStatus === 'Rejeitada') {
        window.idSolicitacaoAtual = id;

        // ✅ Limpa o campo antes de abrir — evita espaços residuais
        const campoMotivo = document.getElementById('motivoRejeicao');
        if (campoMotivo) campoMotivo.value = '';

        document.getElementById('modalRejeicao').classList.add('open');
        return;
    }
}

function fecharModalRejeicao() {
    document.getElementById('modalRejeicao').classList.remove('open');
    document.getElementById('motivoRejeicao').value = '';
    window.idSolicitacaoAtual = null;
}

async function confirmarRejeicao() {
    const motivo = document.getElementById('motivoRejeicao').value.trim();

    if (!motivo || motivo.length < 10) {
        // ✅ Toast no lugar do alert
        const toast = document.createElement('div');
        toast.style.cssText = `
            position: fixed; top: 24px; left: 50%; transform: translateX(-50%);
            z-index: 99999; background: #e74c3c; color: #fff;
            border-radius: 10px; padding: 12px 24px;
            font-family: Inter, sans-serif; font-size: 0.88rem;
            box-shadow: 0 8px 24px rgba(0,0,0,0.35);
        `;
        toast.textContent = '⚠️ Descreva o motivo da rejeição com pelo menos 10 caracteres.';
        document.body.appendChild(toast);
        setTimeout(() => toast.remove(), 4000);
        return;
    }

    const idSalvo = window.idSolicitacaoAtual;
    fecharModalRejeicao();
    await finalizarMudancaStatus(idSalvo, 'Reprovado', motivo);
}

// ===== FUNÇÕES PARA MODAL DE APROVAÇÃO =====

function abrirModalAprovacao(idSolicitacao) {
    window.idSolicitacaoAtual = idSolicitacao;
    document.getElementById('motivoAprovacao').value = '';
    document.getElementById('modalAprovacao').classList.add('open');
}

function fecharModalAprovacao() {
    document.getElementById('modalAprovacao').classList.remove('open');
    document.getElementById('motivoAprovacao').value = '';
    window.idSolicitacaoAtual = null;
}

async function confirmarAprovacao() {
    const motivo = document.getElementById('motivoAprovacao').value.trim();
    const idSalvo = window.idSolicitacaoAtual;

    if (!idSalvo) {
        alert('Erro: ID da solicitação não encontrado.');
        return;
    }

    // ✅ Texto padrão com acentuação correta
    const motivoFinal = motivo || 'Solicitação atende aos critérios estabelecidos.';

    fecharModalAprovacao();
    await finalizarMudancaStatus(idSalvo, 'Aprovado', motivoFinal);
}

async function finalizarMudancaStatus(id, novoStatus, motivo) {
    if (!gerenteLogado) {
        exibirToastCadastro("Apenas administradores podem alterar o status.", "erro");
        return;
    }

    const idNumerico = Number(id);
    if (!Number.isSafeInteger(idNumerico) || idNumerico <= 0) {
        exibirToastCadastro("Identificador da solicitação inválido.", "erro");
        return;
    }

    const statusNormalizado = novoStatus === "Rejeitada" ? "Reprovado" : novoStatus;
    if (statusNormalizado !== "Aprovado" && statusNormalizado !== "Reprovado") {
        exibirToastCadastro("Status informado inválido.", "erro");
        return;
    }

    const statusExibicao = statusNormalizado === "Aprovado" ? "aprovada" : "reprovada";
    const solicitacaoLocal = solicitacoesOriginais.find(item => String(item.id) === String(idNumerico));

    if (!solicitacaoLocal) {
        exibirToastCadastro("Solicitação não encontrada na tela.", "erro");
        return;
    }

    mostrarLoadingOverlay(
        "Processando...",
        statusNormalizado === "Aprovado"
            ? "Efetivando aprovação da solicitação."
            : "Efetivando reprovação da solicitação."
    );

    try {
        const resultado = await apiJson(`/api/solicitacoes/${idNumerico}/status`, {
            method: "PATCH",
            body: JSON.stringify({
                status: statusNormalizado,
                motivo: String(motivo || "").trim()
            })
        });

        const solicitacaoAtualizada = resultado.solicitacao;
        if (!solicitacaoAtualizada) {
            throw new Error("O servidor não retornou a solicitação atualizada.");
        }

        const indice = solicitacoesOriginais.findIndex(item => String(item.id) === String(idNumerico));
        if (indice !== -1) {
            solicitacoesOriginais[indice] = {
                ...solicitacoesOriginais[indice],
                ...solicitacaoAtualizada
            };
        }

        await carregarDados();

        const notificacao = resultado.notificacao;
        let mensagemFinal = `Solicitação ${statusExibicao} com sucesso.`;

        if (notificacao?.erro || notificacao?.ok === false || Number(notificacao?.falhas || 0) > 0) {
            mensagemFinal = `Solicitação ${statusExibicao} com sucesso, mas a notificação por e-mail falhou. Consulte os logs do servidor.`;
        } else if (notificacao?.ignorado) {
            mensagemFinal = `Solicitação ${statusExibicao} com sucesso, mas a notificação foi ignorada.`;
        } else if (notificacao?.ok) {
            mensagemFinal = `Solicitação ${statusExibicao} com sucesso e notificação enviada.`;
        }

        exibirToastCadastro(mensagemFinal, "sucesso");
    } catch (error) {
        console.error("Erro ao atualizar status:", error);
        exibirToastCadastro(`Erro ao alterar status: ${error.message}`, "erro");
    } finally {
        esconderLoadingOverlay();
    }
}

function mostrarWelcome() {
    const ws = document.getElementById('welcome-screen');
    ws.style.display = 'flex';
    ws.style.visibility = 'visible';
    ws.style.opacity = '1';
    ws.classList.remove('hidden');
    ws.classList.remove('ativo');
}

function esconderWelcome() {
    const ws = document.getElementById('welcome-screen');
    ws.style.display = 'none';
    ws.classList.remove('hidden');
    ws.classList.remove('ativo');
}

// ===== MOSTRAR LOGIN =====
function mostrarLogin() {
    const welcomeCard = document.querySelector('.welcome-card');
    const loginModal  = document.getElementById('login-modal');

    if (!welcomeCard || !loginModal) return;

    welcomeCard.classList.add('saindo');

    setTimeout(() => {
        esconderWelcome();
        welcomeCard.classList.remove('saindo');
        loginModal.classList.add('open');

        const loginBox = document.querySelector('.login-box');
        if (loginBox) {
            loginBox.classList.remove('entrando');
            void loginBox.offsetWidth;
            loginBox.classList.add('entrando');
        }
    }, 80); // era 280ms
}

// ===== VOLTAR =====
function fecharLogin() {
    const loginModal  = document.getElementById('login-modal');
    const welcomeCard = document.querySelector('.welcome-card');

    if (!loginModal || !welcomeCard) return;

    const loginBox = document.querySelector('.login-box');
    if (loginBox) {
        loginBox.style.animation = 'fadeScaleOut 0.15s cubic-bezier(0.16, 1, 0.3, 1) both'; // era 0.25s
    }

    setTimeout(() => {
        loginModal.classList.remove('open');
        if (loginBox) loginBox.style.animation = '';
        welcomeCard.style.animation = 'none';
        welcomeCard.style.opacity   = '1';
        welcomeCard.style.transform = 'none';
        void welcomeCard.offsetWidth;
        mostrarWelcome();
    }, 80); // era 220ms
}

// ===== APÓS LOGIN BEM-SUCEDIDO =====
function fecharLoginAposAutenticacao(callback) {
    const loginModal = document.getElementById('login-modal');
    const loginBox   = document.querySelector('.login-box');

    if (loginBox) {
        loginBox.style.animation = 'fadeScaleOut 0.15s cubic-bezier(0.16, 1, 0.3, 1) both'; // era 0.25s
    }

    setTimeout(() => {
        if (loginModal) {
            loginModal.classList.remove('open');
            loginModal.style.display = '';
        }
        if (loginBox) loginBox.style.animation = '';
        esconderWelcome();
        if (callback) callback();
    }, 80); // era 220ms
}

// ===== ACESSO SOLICITANTE =====
function acessoSolicitante() {
    esconderWelcome();
    document.getElementById('login-modal').style.display = 'none';
    document.querySelectorAll('.admin-only').forEach(el => {
        el.setAttribute('style', 'display: none !important');
    });
    const botaoSolicitacao = document.querySelector('button[onclick*="aba-solicitacao"]');
    if (botaoSolicitacao) abrirAbaMain('aba-solicitacao', botaoSolicitacao);
}

async function realizarLogin(event) {
    if (event) event.preventDefault();

    const emailInput = document.getElementById('login-email');
    const senhaInput = document.getElementById('login-password');
    const erroEl = document.getElementById('login-error');

    if (!emailInput || !senhaInput || !erroEl) return;

    const email = String(emailInput.value || '')
        .trim()
        .toLowerCase();

    const senha = String(senhaInput.value || '');

    erroEl.textContent = '';

    if (!email || !senha) {
        erroEl.textContent =
            'Preencha e-mail e senha para continuar.';
        return;
    }

    try {
        const resposta = await fetch(
            `${API_BASE_URL}/api/auth/login`,
            {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify({ email, senha })
            }
        );

        const corpo = await resposta.json().catch(() => ({}));

        if (
            !resposta.ok ||
            !corpo.token ||
            !corpo.usuario
        ) {
            erroEl.textContent =
                corpo.message ||
                'Nao foi possivel validar o login.';
            return;
        }

        senhaInput.value = '';
        logoutPorInatividade = false;

        await ativarSessaoNaInterface(
            corpo.usuario,
            corpo.token
        );
    } catch (error) {
        console.error('Erro no login:', error);

        erroEl.textContent =
            'Nao foi possivel autenticar no momento.';
    }
}

let meuGrafico = null;
let meuGraficoDonut = null;
let meuGraficoStatusBarras = null;
let ultimos30Ativo = false;
let graficosCarregados = false;

function toggleUltimos30() {
    const btn = document.getElementById('btn-ultimos30');
    const anoFiltro = document.getElementById('filtroAnoVolume').value;
    const mesFiltro = document.getElementById('filtroMesVolume').value;

    if (ultimos30Ativo) {
        // Desativa — volta ao estado normal
        ultimos30Ativo = false;
        btn.classList.remove('ativo');
        renderizarGraficos(null, anoFiltro, mesFiltro);
    } else {
        // Ativa — aplica filtro de 30 dias e destaca o botão
        ultimos30Ativo = true;
        btn.classList.add('ativo');
        renderizarGraficos(30);
    }
}

function resetUltimos30() {
    ultimos30Ativo = false;
    const btn = document.getElementById('btn-ultimos30');
    if (btn) {
        btn.classList.remove('ativo');
        btn.style.background = '';
        btn.style.color = '';
        btn.style.borderColor = '';
    }
}

function inicializarGraficosUmaVez() {
    if (graficosCarregados) return;
    if (!solicitacoesOriginais || !solicitacoesOriginais.length) return;

    graficosCarregados = true;
    preencherAnosVolume();

    const abaOcorrencias = document.getElementById('aba-ocorrencias');
    if (abaOcorrencias && abaOcorrencias.classList.contains('show')) {
        renderizarGraficosQuandoAbaEstiverPronta();
    }
}

function renderizarGraficos(dias = 30, anoFiltro = '', mesFiltro = '') {
    const ctxLinha = document.getElementById('graficoSolicitacoes').getContext('2d');
    const ctxDonut = document.getElementById('graficoDonutDecisao').getContext('2d');

    // ===== 1️⃣ Filtrar solicitações antes do processamento =====
    let dadosParaProcessar = [...solicitacoesOriginais];

    if (anoFiltro || mesFiltro) {
        dadosParaProcessar = dadosParaProcessar.filter(sol => {
            const dataCriacao = sol.criado_em || sol.created_at;
            if (!dataCriacao) return false;
            const dataObj = new Date(dataCriacao);
            const anoItem = dataObj.getFullYear().toString();
            const mesItem = (dataObj.getMonth() + 1).toString().padStart(2, '0');
            const bateAno = anoFiltro ? (anoItem === anoFiltro) : true;
            const bateMes = mesFiltro ? (mesItem === mesFiltro) : true;
            return bateAno && bateMes;
        });
    } else if (dias) {
        const hoje = new Date();
        const limite = new Date();
        limite.setDate(hoje.getDate() - dias);
        dadosParaProcessar = dadosParaProcessar.filter(sol => {
            const dataCriacao = sol.criado_em || sol.created_at;
            return dataCriacao ? new Date(dataCriacao) >= limite : false;
        });
    }

    // ===== 2️⃣ Processar dados filtrados =====
    const contagemPorData = {};
    const contagemDecisao = { 'Código Existente': 0, 'Fabricar': 0, 'Comprar': 0 };
    const contagemStatus  = { 'Aprovada': 0, 'Reprovada': 0, 'Pendente': 0 };

    dadosParaProcessar.forEach(sol => {
        const dataCriacao = sol.criado_em || sol.created_at;
        if (!dataCriacao) return;

        const dataISO = dataCriacao.split('T')[0];
        contagemPorData[dataISO] = (contagemPorData[dataISO] || 0) + 1;

        const dec = sol.decisao === 'Código Existente' ? 'Código Existente' : sol.decisao;
        if (contagemDecisao.hasOwnProperty(dec)) contagemDecisao[dec]++;

        const st = (sol.status || 'Pendente').trim().toLowerCase();
        if (st.includes('aprovado'))                              contagemStatus['Aprovada']++;
        else if (st.includes('reprovado') || st.includes('rejeitado')) contagemStatus['Reprovada']++;
        else                                                       contagemStatus['Pendente']++;
    });

    // ===== 3️⃣ Calcular KPIs =====
    const total = dadosParaProcessar.length;
    const reuso = (contagemDecisao['Código Existente'] || 0) + (contagemDecisao['Fabricar'] || 0);
    const percEficiencia = total > 0 ? ((reuso / total) * 100).toFixed(1) : 0;

    const atualizarTexto = (id, valor) => {
        const el = document.getElementById(id);
        if (el) el.innerText = valor;
    };

    atualizarTexto('kpi-total',      total);
    atualizarTexto('kpi-eficiencia', `${percEficiencia}%`);
    atualizarTexto('kpi-comprar',    contagemDecisao['Comprar']);
    atualizarTexto('kpi-aprovadas',  contagemStatus['Aprovada']);
    atualizarTexto('kpi-reprovadas', contagemStatus['Reprovada']);
    atualizarTexto('kpi-pendentes',  contagemStatus['Pendente']);

    // ===== 4️⃣ Eixos do Gráfico de Linha =====
    let labelsLinha = [];
    let dadosLinha  = [];

    if (anoFiltro && mesFiltro) {
        const mesNum      = parseInt(mesFiltro);
        const daysInMonth = new Date(parseInt(anoFiltro), mesNum, 0).getDate();
        for (let dia = 1; dia <= daysInMonth; dia++) {
            const diaPad  = String(dia).padStart(2, '0');
            const dataStr = `${anoFiltro}-${mesFiltro.padStart(2, '0')}-${diaPad}`;
            labelsLinha.push(diaPad);
            dadosLinha.push(contagemPorData[dataStr] || 0);
        }
    } else if (!anoFiltro && mesFiltro) {
        const anoParaUsar = new Date().getFullYear().toString();
        const mesNum      = parseInt(mesFiltro);
        const daysInMonth = new Date(parseInt(anoParaUsar), mesNum, 0).getDate();
        for (let dia = 1; dia <= daysInMonth; dia++) {
            const diaPad  = String(dia).padStart(2, '0');
            const dataStr = `${anoParaUsar}-${mesFiltro.padStart(2, '0')}-${diaPad}`;
            labelsLinha.push(diaPad);
            dadosLinha.push(contagemPorData[dataStr] || 0);
        }
    } else if (anoFiltro) {
        const mesesNomes = ['Jan','Fev','Mar','Abr','Mai','Jun','Jul','Ago','Set','Out','Nov','Dez'];
        for (let m = 1; m <= 12; m++) {
            const mPad    = String(m).padStart(2, '0');
            const totalMes = Object.keys(contagemPorData)
                .filter(d => d.startsWith(`${anoFiltro}-${mPad}`))
                .reduce((sum, d) => sum + contagemPorData[d], 0);
            labelsLinha.push(mesesNomes[m - 1]);
            dadosLinha.push(totalMes);
        }
    } else if (dias) {
        const hoje = new Date();
        for (let i = dias - 1; i >= 0; i--) {
            const d   = new Date(hoje);
            d.setDate(hoje.getDate() - i);
            const iso = d.toISOString().split('T')[0];
            labelsLinha.push(d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' }));
            dadosLinha.push(contagemPorData[iso] || 0);
        }
    } else {
        const totaisPorMesAno = {};
        Object.keys(contagemPorData).sort().forEach(dataStr => {
            const chave = dataStr.substring(0, 7);
            totaisPorMesAno[chave] = (totaisPorMesAno[chave] || 0) + contagemPorData[dataStr];
        });
        Object.keys(totaisPorMesAno).sort().forEach(chave => {
            const [ano, mes] = chave.split('-');
            const mesesNomes = ['Jan','Fev','Mar','Abr','Mai','Jun','Jul','Ago','Set','Out','Nov','Dez'];
            labelsLinha.push(`${mesesNomes[parseInt(mes) - 1]}/${ano.slice(2)}`);
            dadosLinha.push(totaisPorMesAno[chave]);
        });
    }

    // ===== 5️⃣ Gráfico de Linha =====
if (meuGrafico) meuGrafico.destroy();

const mediaDiaria = dadosLinha.length > 0
    ? parseFloat((dadosLinha.reduce((a, b) => a + b, 0) / dadosLinha.length).toFixed(1))
    : 0;

meuGrafico = new Chart(ctxLinha, {
    type: 'line',
    data: {
        labels: labelsLinha,
        datasets: [
            {
                label: 'Volume de Solicitações',
                data: dadosLinha,
                borderColor: '#e60000',
                backgroundColor: (ctx) => {
                    const gradient = ctx.chart.ctx.createLinearGradient(0, 0, 0, 300);
                    gradient.addColorStop(0, 'rgba(230,0,0,0.18)');
                    gradient.addColorStop(1, 'rgba(230,0,0,0.0)');
                    return gradient;
                },
                tension: 0.4,
                fill: true,
                pointRadius: labelsLinha.length <= 30 ? 4 : 0,
                pointHoverRadius: 6,
                pointBackgroundColor: '#fff',
                pointBorderColor: '#e60000',
                pointBorderWidth: 2,
                borderWidth: 2.5,
            },
            {
                label: 'Média',
                data: Array(labelsLinha.length).fill(mediaDiaria),
                borderColor: 'rgba(148,163,184,0.5)',
                borderDash: [6, 4],
                borderWidth: 1.5,
                pointRadius: 0,
                pointHoverRadius: 0,
                fill: false,
                tension: 0,
            }
        ]
    },
    options: {
        responsive: true,
        maintainAspectRatio: false,
        interaction: { mode: 'index', intersect: false },
        plugins: {
            legend: { display: false },
            tooltip: {
                backgroundColor: '#0f172a',
                titleColor: '#94a3b8',
                bodyColor: '#f1f5f9',
                padding: 12,
                cornerRadius: 10,
                borderColor: 'rgba(255,255,255,0.08)',
                borderWidth: 1,
                callbacks: {
                    title: items => `📅 ${items[0].label}`,
                    label: item => {
                        if (item.datasetIndex === 1) return `  Média: ${item.raw}`;
                        return `  ${item.raw} solicitação${item.raw !== 1 ? 'ões' : ''}`;
                    }
                }
            }
        },
        scales: {
            x: {
                grid: { display: false },
                ticks: {
                    color: '#94a3b8',
                    font: { size: 11 },
                    maxRotation: 0,
                    maxTicksLimit: 12
                },
                border: { display: false }
            },
            y: {
                beginAtZero: true,
                grid: { color: 'rgba(0,0,0,0.05)', drawBorder: false },
                ticks: {
                    color: '#94a3b8',
                    font: { size: 11 },
                    stepSize: 1,
                    precision: 0
                },
                border: { display: false }
            }
        }
    }
});

    // ===== 6️⃣ Donut — Decisão de Atendimento =====
    const totalDecisao = (contagemDecisao['Código Existente'] + contagemDecisao['Fabricar'] + contagemDecisao['Comprar']) || 1;

    const decisaoConfig = [
        { label: 'Cód. Existente', key: 'Código Existente', cor: '#2ecc71', icone: '✅' },
        { label: 'Fabricar',       key: 'Fabricar',         cor: '#f1c40f', icone: '🏭' },
        { label: 'Comprar',        key: 'Comprar',          cor: '#e74c3c', icone: '📦' },
    ];

    const legendaEl = document.getElementById('legendaDecisao');
    if (legendaEl) {
        legendaEl.innerHTML = decisaoConfig.map(d => {
            const val  = contagemDecisao[d.key] || 0;
            const perc = ((val / totalDecisao) * 100).toFixed(1);
            return `
                <div style="display:flex; align-items:center; gap:10px;">
                    <div style="width:10px;height:10px;border-radius:50%;background:${d.cor};flex-shrink:0;"></div>
                    <div style="flex:1;">
                        <div style="display:flex;justify-content:space-between;align-items:center;">
                            <span style="font-size:0.78rem;color:#334155;font-weight:600;">${d.icone} ${d.label}</span>
                            <span style="font-size:0.78rem;font-weight:700;color:#0f172a;">${perc}%</span>
                        </div>
                        <div style="height:4px;background:#f1f5f9;border-radius:99px;margin-top:4px;overflow:hidden;">
                            <div style="height:100%;width:${perc}%;background:${d.cor};border-radius:99px;transition:width 0.6s ease;"></div>
                        </div>
                        <div style="font-size:0.7rem;color:#94a3b8;margin-top:2px;">${val} solicitação${val !== 1 ? 'ões' : ''}</div>
                    </div>
                </div>`;
        }).join('');
    }

    const barraEl = document.getElementById('barraProorcaoDecisao');
    if (barraEl) {
        barraEl.innerHTML = decisaoConfig.map(d => {
            const perc = ((contagemDecisao[d.key] || 0) / totalDecisao * 100).toFixed(1);
            return `<div style="height:100%;width:${perc}%;background:${d.cor};transition:width 0.6s ease;" title="${d.label}: ${perc}%"></div>`;
        }).join('');
    }

    if (meuGraficoDonut) meuGraficoDonut.destroy();
    meuGraficoDonut = new Chart(ctxDonut, {
        type: 'doughnut',
        data: {
            labels: decisaoConfig.map(d => d.label),
            datasets: [{
                data: decisaoConfig.map(d => contagemDecisao[d.key] || 0),
                backgroundColor: decisaoConfig.map(d => d.cor),
                borderWidth: 3,
                borderColor: '#ffffff',
                hoverOffset: 8
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            cutout: '72%',
            plugins: {
                legend: { display: false },
                tooltip: {
                    callbacks: {
                        label: ctx => {
                            const val  = ctx.raw;
                            const perc = ((val / totalDecisao) * 100).toFixed(1);
                            return `  ${val} (${perc}%)`;
                        }
                    }
                }
            }
        }
    });

    // ===== 7️⃣ Barras Horizontais — Status de Aprovação =====
    const totalStatus = (contagemStatus['Aprovada'] + contagemStatus['Reprovada'] + contagemStatus['Pendente']) || 1;

    const statusConfig = [
        { label: 'Aprovadas',  key: 'Aprovada',  cor: '#2ecc71', bg: 'rgba(46,204,113,0.08)',  icone: '✅' },
        { label: 'Reprovadas', key: 'Reprovada', cor: '#e74c3c', bg: 'rgba(231,76,60,0.08)',   icone: '❌' },
        { label: 'Pendentes',  key: 'Pendente',  cor: '#f1c40f', bg: 'rgba(241,196,15,0.08)',  icone: '⏳' },
    ];

    const barrasEl = document.getElementById('barrasStatus');
    if (barrasEl) {
        barrasEl.innerHTML = statusConfig.map(s => {
            const val  = contagemStatus[s.key] || 0;
            const perc = ((val / totalStatus) * 100).toFixed(1);
            return `
                <div>
                    <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;">
                        <div style="display:flex;align-items:center;gap:8px;">
                            <div style="width:28px;height:28px;border-radius:8px;background:${s.bg};display:flex;align-items:center;justify-content:center;font-size:0.8rem;">${s.icone}</div>
                            <span style="font-size:0.85rem;font-weight:600;color:#334155;">${s.label}</span>
                        </div>
                        <div style="display:flex;align-items:center;gap:8px;">
                            <span style="font-size:0.75rem;color:#94a3b8;">${perc}%</span>
                            <span style="font-size:1rem;font-weight:700;color:#0f172a;">${val}</span>
                        </div>
                    </div>
                    <div style="height:8px;background:#f1f5f9;border-radius:99px;overflow:hidden;">
                        <div style="height:100%;width:${perc}%;background:${s.cor};border-radius:99px;transition:width 0.8s cubic-bezier(0.16,1,0.3,1);"></div>
                    </div>
                </div>`;
        }).join('');
    }

    const resumoEl = document.getElementById('resumoStatus');
    if (resumoEl) {
        const taxaAprov  = ((contagemStatus['Aprovada']  / totalStatus) * 100).toFixed(1);
        const taxaReprov = ((contagemStatus['Reprovada'] / totalStatus) * 100).toFixed(1);
        resumoEl.innerHTML = `
            <div style="text-align:center;">
                <div style="font-size:1.1rem;font-weight:800;color:#2ecc71;">${taxaAprov}%</div>
                <div style="font-size:0.7rem;color:#94a3b8;margin-top:2px;">Taxa de aprovação</div>
            </div>
            <div style="text-align:center;">
                <div style="font-size:1.1rem;font-weight:800;color:#0f172a;">${totalStatus}</div>
                <div style="font-size:0.7rem;color:#94a3b8;margin-top:2px;">Total analisadas</div>
            </div>
            <div style="text-align:center;">
                <div style="font-size:1.1rem;font-weight:800;color:#e74c3c;">${taxaReprov}%</div>
                <div style="font-size:0.7rem;color:#94a3b8;margin-top:2px;">Taxa de reprovação</div>
            </div>`;
    }

    // Canvas legado escondido — mantido para não quebrar referências
    if (meuGraficoStatusBarras) meuGraficoStatusBarras.destroy();
    const ctxStatusEl = document.getElementById('graficoStatusBarras');
    if (ctxStatusEl) ctxStatusEl.style.display = 'none';
}

function preencherAnosVolume() {
    const selectAno = document.getElementById('filtroAnoVolume');
    if (!selectAno) return;

    const anoAtual = new Date().getFullYear().toString();
    const anos = new Set();

    // Sempre garante o ano atual, mesmo sem dados
    anos.add(anoAtual);

    // Adiciona anos das solicitações existentes
    if (Array.isArray(solicitacoesOriginais)) {
        solicitacoesOriginais.forEach(sol => {
            const data = sol.criado_em || sol.created_at || sol.criadoem || sol.createdat;
            if (data) anos.add(data.split('-')[0]);
        });
    }

    selectAno.innerHTML = `<option value="">Todos os anos</option>`;
    [...anos].sort().reverse().forEach(ano => {
        const option = document.createElement('option');
        option.value = ano;
        option.textContent = ano;
        if (ano === anoAtual) option.selected = true;
        selectAno.appendChild(option);
    });

}

let minhasSolicitacoesOriginais = [];
let minhasSolicitacoesCarregadas = false;

async function carregarMinhasSolicitacoes() {
    if (minhasSolicitacoesCarregadas) return;
    const tbody = document.getElementById('tabelaMinhasSolicitacoes');
    if (tbody) {
        tbody.innerHTML = `<tr><td colspan="11" style="text-align:center; color:#64748b;">Carregando solicitações...</td></tr>`;
    }
    try {
        const dados = await apiJson('/api/public/minhas-solicitacoes');
        minhasSolicitacoesOriginais = Array.isArray(dados) ? dados : [];
        minhasSolicitacoesCarregadas = true;
    } catch (error) {
        console.error("Erro ao carregar minhas solicitações:", error);
        minhasSolicitacoesOriginais = [];
        minhasSolicitacoesCarregadas = false;
    }
    filtrarMinhasSolicitacoes();
}

async function filtrarMinhasSolicitacoes() {
    const emailDigitado = document.getElementById('filtroEmailMinhas').value.toLowerCase().trim();
    const tbody = document.getElementById('tabelaMinhasSolicitacoes');
    if (!tbody) return;

    if (!emailDigitado) {
        tbody.innerHTML = `<tr><td colspan="11" style="text-align:center; color:#999;">
            Digite seu e-mail para consultar suas solicitações.</td></tr>`;
        return;
    }

    if (emailDigitado.length < 3) {
        tbody.innerHTML = `<tr><td colspan="11" style="text-align:center; color:#999;">
            Digite pelo menos 3 caracteres para pesquisar.</td></tr>`;
        return;
    }

    let solicitacoesFiltradas = [];

    try {
        const dados = await apiJson(`/api/public/minhas-solicitacoes?q=${encodeURIComponent(emailDigitado)}`);
        solicitacoesFiltradas = Array.isArray(dados) ? dados : [];
    } catch (error) {
        console.error('Erro ao consultar minhas solicitações:', error);
        tbody.innerHTML = `<tr><td colspan="11" style="text-align:center; color:#dc2626;">
            ${error.message || 'Não foi possível consultar as solicitações.'}</td></tr>`;
        return;
    }

    if (solicitacoesFiltradas.length === 0) {
        tbody.innerHTML = `<tr><td colspan="11" style="text-align:center; color:#999;">
            Nenhuma solicitação encontrada.</td></tr>`;
        return;
    }

    const html = solicitacoesFiltradas.map(sol => {
        const stNormalizado = (sol.status || 'Pendente').toString().trim().toLowerCase();

        let classeStatus = 'pendente';
        if (stNormalizado.includes('aprovado')) classeStatus = 'processado';
        if (stNormalizado.includes('reprovado') || stNormalizado.includes('rejeitada')) classeStatus = 'reprovado';

        let corDecisao = '#f1c40f';
        let iconeDecisao = '⚙️';
        const decisao = (sol.decisao || '').toUpperCase();

        if (decisao.includes('COMPRAR')) {
            corDecisao = '#e74c3c';
            iconeDecisao = '📦';
        } else if (decisao.includes('FABRICAR')) {
            corDecisao = '#f1c40f';
            iconeDecisao = '🏭';
        } else if (decisao.includes('CÓDIGO EXISTENTE') || decisao.includes('CODIGO EXISTENTE')) {
            corDecisao = '#2ecc71';
            iconeDecisao = '✅';
        }

        const motivoTexto = (sol.motivorejeicao || sol.motivo || '')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;')
            .replace(/\n/g, ' ')
            .replace(/\r/g, '');

        const urlArquivo = sol.arquivourl || sol.arquivo_url || '';

        let botaoMotivo = '-';
        if (motivoTexto || urlArquivo) {
            botaoMotivo = `<button class="btn-small" onclick="verMotivo('${motivoTexto}', '${urlArquivo}')">
                <i class="fas fa-eye"></i> Solicitação
            </button>`;
        }

        const campoMotivoDec = stNormalizado.includes('reprovado')
            ? (sol.motivorejeicao || '')
            : (sol.motivoaprovacao || '');

        const corMotivoDec = stNormalizado.includes('reprovado') ? '#e74c3c' : '#27ae60';
        let tdMotivoDec;

        if (campoMotivoDec && campoMotivoDec.trim().length > 0) {
            const textoSeguro = campoMotivoDec
                .replace(/"/g, '&quot;')
                .replace(/'/g, '&#39;')
                .replace(/\n/g, ' ')
                .replace(/\r/g, '');

            tdMotivoDec = `<td style="text-align:center">
                <button class="btn-small btn-ver-motivo-minhas"
                    data-texto="${textoSeguro}"
                    data-tipo="${stNormalizado.includes('reprovado') ? 'rejeicao' : 'aprovacao'}"
                    style="color:${corMotivoDec}; font-weight:bold;">
                    <i class="fas fa-eye"></i> Motivo
                </button>
            </td>`;
        } else {
            tdMotivoDec = `<td style="text-align:center; color:#ccc;">—</td>`;
        }

        const codigoCriado = sol.codigo_criado || sol.codigocriado || '';
        const tdCodigo = (codigoCriado && String(codigoCriado).trim().length > 0)
            ? `<td style="text-align:center"><strong style="color:#15803d; font-size:0.95em">${codigoCriado}</strong></td>`
            : `<td style="text-align:center; color:#ccc;">—</td>`;

        let tdAcoes = '';
        if (stNormalizado === 'pendente') {
            tdAcoes = `<td style="text-align:center">
                <button class="btn-small" onclick="abrirModalEdicao('${sol.id}')"
                        style="background:#3498db; color:white; border:none; padding:4px 8px; border-radius:4px; cursor:pointer;"
                        title="Editar Solicitação">
                    <i class="fas fa-edit"></i> Editar
                </button>
            </td>`;
        } else {
            tdAcoes = `<td style="text-align:center; color:#bbb;" title="Solicitações finalizadas não podem ser editadas">
                <i class="fas fa-lock"></i>
            </td>`;
        }

        return `<tr>
            <td style="text-align:center; vertical-align:middle; white-space:nowrap;">
                <strong>${sol.numero_solicitacao || '---'}</strong>
            </td>
            <td style="text-align:center; vertical-align:middle; white-space:normal; line-height:1.15;">
                ${(sol.criado_em || sol.criadoem) ? (() => {
                    const data = new Date(sol.criado_em || sol.criadoem);
                    return `<span style="display:block; text-align:center;">${data.toLocaleDateString('pt-BR')}</span>
                            <span style="display:block; text-align:center;">${data.toLocaleTimeString('pt-BR')}</span>`;
                })() : '---'}
            </td>
            <td style="text-align:left; vertical-align:middle; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; max-width:160px;">
                ${sol.material || '---'}
            </td>
            <td style="text-align:left; vertical-align:middle; white-space:nowrap;">
                ${sol.bitola || '---'} mm x ${sol.largura || '---'} mm x ${sol.comprimento || '---'} mm
            </td>
            <td style="text-align:left; vertical-align:middle;">
                <span style="display:block; font-weight:500;">${sol.email_solicitante || sol.emailsolicitante || sol.email || '---'}</span>
                ${sol.fabrica ? `<span style="display:block; font-size:0.75rem; color:var(--text-muted); margin-top:2px;">
                    <i class="fas fa-industry" style="font-size:0.65rem;"></i> ${sol.fabrica}
                </span>` : ''}
            </td>
            <td style="text-align:center; vertical-align:middle;">${botaoMotivo}</td>
            <td style="text-align:center; vertical-align:middle;">
                <div style="display:flex; justify-content:center; align-items:center; gap:8px; color:${corDecisao}; font-weight:bold; width:100%;">
                    <span style="font-size:1.2em;">${iconeDecisao}</span>
                    <span>${sol.decisao || '---'}</span>
                </div>
            </td>
            <td style="text-align:center; vertical-align:middle;">
                <span class="badge ${classeStatus}">${sol.status || 'Pendente'}</span>
            </td>
            ${tdMotivoDec}
            ${tdCodigo}
            ${tdAcoes}
        </tr>`;
    }).join('');

    tbody.innerHTML = html;
}

function limparFiltroMinhas() {
    document.getElementById('filtroEmailMinhas').value = '';
    const tbody = document.getElementById('tabelaMinhasSolicitacoes');

    if (tbody) {
        tbody.innerHTML = `<tr><td colspan="11" style="text-align:center; color:#999;">
            Digite seu e-mail para consultar suas solicitações.
        </td></tr>`;
    }
}

// ===== MODAL DE EXCLUSÃO =====
let _deletarTabela = null
let _deletarId     = null

function deletarItem(tabela, id) {
    _deletarTabela = tabela
    _deletarId     = id
    document.getElementById('modalConfirmarExclusao').classList.add('open')
    document.getElementById('btnConfirmarExclusao').onclick = confirmarExclusao
}

function fecharModalExclusao() {
    document.getElementById('modalConfirmarExclusao').classList.remove('open')
    _deletarTabela = null
    _deletarId     = null
}

async function confirmarExclusao() {
    if (!_deletarTabela || !_deletarId) {
        return;
    }

    const tabelasPermitidas = new Set([
        'chapas',
        'bobinas'
    ]);

    if (!tabelasPermitidas.has(_deletarTabela)) {
        exibirToastCadastro(
            'Tipo de registro inválido para exclusão.',
            'erro'
        );
        fecharModalExclusao();
        return;
    }

    if (!gerenteLogado) {
        exibirToastCadastro(
            'Apenas administradores podem excluir registros.',
            'erro'
        );
        fecharModalExclusao();
        return;
    }

    const botao =
        document.getElementById(
            'btnConfirmarExclusao'
        );

    if (botao) {
        botao.disabled = true;
        botao.innerHTML =
            '<span class="spinner"></span> Excluindo...';
    }

    try {
        await apiJson(
            `/api/${_deletarTabela}/${
                encodeURIComponent(_deletarId)
            }`,
            {
                method: 'DELETE'
            }
        );

        fecharModalExclusao();

        exibirToastCadastro(
            'Item excluído com sucesso.',
            'sucesso'
        );

        await carregarDados();
    } catch (error) {
        console.error(
            'Erro ao excluir item:',
            error
        );

        exibirToastCadastro(
            'Erro ao excluir: ' + error.message,
            'erro'
        );
    } finally {
        if (botao) {
            botao.disabled = false;
            botao.innerHTML = 'Sim, excluir';
        }
    }
}

function limparFiltroHistorico() {
        const input = document.getElementById('filtroHistoricoInput');
        if (input) {
            input.value = '';
            input.dispatchEvent(new Event('input'));
        }
    }

function limparTodosFiltrosHistorico() {
    // 1. Localiza a linha onde estão os filtros pelo ID que usamos no THEAD
    const linhaFiltros = document.getElementById('filtros-historico');
    
    if (linhaFiltros) {
        // 2. Limpa todos os inputs (Número, Data e Motivo)
        const inputs = linhaFiltros.querySelectorAll('input');
        inputs.forEach(input => input.value = '');

        // 3. Limpa todos os selects (Material, Dimensões, Solicitante, Decisão e Status)
        const selects = linhaFiltros.querySelectorAll('select');
        selects.forEach(select => select.value = '');

        // 4. Recarrega a tabela mostrando todos os dados novamente
        if (typeof filtrarTabelaHistorico === "function") {
            filtrarTabelaHistorico();
        }
    }
}

function abrirModalCodigoNovo(idSolicitacao, emailSolicitante = "") {
    if (!gerenteLogado) {
        exibirToastCadastro("Apenas administradores podem cadastrar códigos.", "erro");
        return;
    }

    const idNumerico = Number(idSolicitacao);
    if (!Number.isSafeInteger(idNumerico) || idNumerico <= 0) {
        exibirToastCadastro("Identificador da solicitação inválido.", "erro");
        return;
    }

    const modal = document.getElementById("modalCodigoNovo");
    const hiddenId = document.getElementById("hdnSolicitacaoIdCodigo");
    const input = document.getElementById("inputCodigoNovo");
    const infoSolicitacao = document.getElementById("codigoNovoInfoSolicitacao");
    const dicaFormato = document.getElementById("codigoNovoDicaFormato");

    if (!modal || !hiddenId || !input) {
        exibirToastCadastro("Não foi possível abrir o modal de código.", "erro");
        return;
    }

    hiddenId.value = String(idNumerico);
    window.codigoNovoPendente = null;

    input.value = "";
    input.maxLength = 9;
    input.placeholder = "Ex: 123456789";
    input.setAttribute("inputmode", "numeric");
    input.setAttribute("autocomplete", "off");
    input.setAttribute("maxlength", "9");

    input.oninput = function () {
        this.value = String(this.value || "").replace(/\D/g, "").slice(0, 9);
        window.codigoNovoPendente = this.value;
    };

    input.onkeydown = function (e) {
        const teclasPermitidas = [
            "Backspace", "Delete", "Tab", "Escape", "Enter",
            "ArrowLeft", "ArrowRight", "Home", "End"
        ];

        if (teclasPermitidas.includes(e.key) || (e.ctrlKey || e.metaKey)) {
            return;
        }

        if (!/^\d$/.test(e.key)) {
            e.preventDefault();
        }
    };

    if (infoSolicitacao) {
        infoSolicitacao.textContent = emailSolicitante
            ? `Solicitação vinculada ao usuário: ${emailSolicitante}`
            : `Solicitação vinculada ao ID ${idNumerico}`;
    }

    if (dicaFormato) {
        dicaFormato.textContent = "Informe exatamente 9 dígitos, sem pontos. Exemplo: 123456789";
    }

    modal.classList.add("open");
    modal.style.display = "flex";

    setTimeout(() => input.focus(), 80);
}

function obterElementosModalCodigoNovo() {
    const modal =
        document.getElementById("modalCodigoNovo") ||
        document.getElementById("modal-codigo-novo") ||
        document.querySelector("[data-modal='codigo-novo']");

    const input =
        document.getElementById("inputCodigoNovo") ||
        document.getElementById("codigoNovoInput");

    const hiddenId =
        document.getElementById("hdnSolicitacaoIdCodigo") ||
        document.getElementById("codigoNovoSolicitacaoId");

    const hiddenEmail =
        document.getElementById("hdnSolicitacaoEmailCodigo") ||
        document.getElementById("codigoNovoSolicitacaoEmail");

    const botao =
        document.getElementById("btnSalvarCodigoNovo");

    return { modal, input, hiddenId, hiddenEmail, botao };
}

function obterNumeroSolicitacaoNormalizado(solicitacao) {
    return (
        solicitacao?.numerosolicitacao ||
        solicitacao?.numero_solicitacao ||
        solicitacao?.numeroSolicitacao ||
        solicitacao?.numero ||
        "---"
    );
}

function abrirModalCodigoNovo(idSolicitacao, emailSolicitante = "") {
    if (!gerenteLogado) {
        exibirToastCadastro("Apenas administradores podem cadastrar códigos.", "erro");
        return;
    }

    const idNumerico = Number(idSolicitacao);
    if (!Number.isSafeInteger(idNumerico) || idNumerico <= 0) {
        exibirToastCadastro("Identificador da solicitação inválido.", "erro");
        return;
    }

    const { modal, input, hiddenId, hiddenEmail, botao } = obterElementosModalCodigoNovo();

    if (!modal || !input || !hiddenId) {
        exibirToastCadastro("Não foi possível abrir o modal de código.", "erro");
        return;
    }

    hiddenId.value = String(idNumerico);
    if (hiddenEmail) hiddenEmail.value = String(emailSolicitante || "");

    window.codigoNovoPendente = null;
    window.codigoNovoProcessando = false;

    input.value = "";
    input.maxLength = 9;
    input.placeholder = "123456789";
    input.setAttribute("inputmode", "numeric");
    input.setAttribute("autocomplete", "off");
    input.setAttribute("maxlength", "9");

    input.oninput = function () {
        this.value = String(this.value || "").replace(/\D/g, "").slice(0, 9);
        window.codigoNovoPendente = this.value;
    };

    input.onkeydown = function (e) {
        const teclasPermitidas = [
            "Backspace", "Delete", "Tab", "Escape", "Enter",
            "ArrowLeft", "ArrowRight", "Home", "End"
        ];

        if (teclasPermitidas.includes(e.key) || e.ctrlKey || e.metaKey) return;
        if (!/^\d$/.test(e.key)) e.preventDefault();
    };

    if (botao) {
        botao.disabled = false;
        botao.innerHTML = "CONFIRMAR E ENVIAR";
    }

    modal.classList.add("open");
    modal.classList.add("active");
    modal.setAttribute("aria-hidden", "false");
    modal.style.display = "flex";
    modal.style.opacity = "1";
    modal.style.visibility = "visible";
    modal.style.pointerEvents = "auto";

    setTimeout(() => input.focus(), 80);
}

function fecharModalCodigoNovo() {
    const modal = document.getElementById("modalCodigoNovo");
    const input = document.getElementById("inputCodigoNovo");
    const hiddenId = document.getElementById("hdnSolicitacaoIdCodigo");
    const hiddenEmail = document.getElementById("hdnSolicitacaoEmailCodigo");

    if (input) {
        input.value = "";
        input.blur();
        input.style.borderColor = "";
        input.style.boxShadow = "";
    }

    if (hiddenId) hiddenId.value = "";
    if (hiddenEmail) hiddenEmail.value = "";

    window.codigoNovoPendente = null;

    if (modal) {
        modal.classList.remove("open");
        modal.style.display = "none";
        modal.style.opacity = "0";
        modal.style.visibility = "hidden";
        modal.style.pointerEvents = "none";
    }
}

function fecharModalConfirmarCodigo() {
    const modal = document.getElementById("modalConfirmarCodigo");
    if (!modal) return;

    modal.classList.remove("open");
    modal.style.display = "none";
    modal.style.opacity = "0";
    modal.style.visibility = "hidden";
    modal.style.pointerEvents = "none";
}

function pedirConfirmacaoCodigo() {
    const input = document.getElementById("inputCodigoNovo");
    const codigo = String(input?.value || "").replace(/\D/g, "").slice(0, 9);
    const email = document.getElementById("hdnSolicitacaoEmailCodigo")?.value || "";
    const modalConfirmacao = document.getElementById("modalConfirmarCodigo");

    if (!/^\d{9}$/.test(codigo)) {
        exibirToastCadastro("Informe um código com exatamente 9 dígitos numéricos.", "erro");
        if (input) {
            input.focus();
            input.style.borderColor = "#dc2626";
            input.style.boxShadow = "0 0 0 3px rgba(220,38,38,0.10)";
            setTimeout(() => {
                input.style.borderColor = "";
                input.style.boxShadow = "";
            }, 2000);
        }
        return;
    }

    window.codigoNovoPendente = codigo;

    if (input) input.value = codigo;

    document.getElementById("confirm-codigo-texto").textContent = codigo;
    document.getElementById("confirm-email-texto").textContent = email || "E-mail não informado";

    if (modalConfirmacao) {
        modalConfirmacao.classList.add("open");
        modalConfirmacao.style.display = "flex";
        modalConfirmacao.style.opacity = "1";
        modalConfirmacao.style.visibility = "visible";
        modalConfirmacao.style.pointerEvents = "auto";
    }
}

async function salvarCodigoNovo() {
    if (window.codigoNovoProcessando) return;

    if (!gerenteLogado) {
        exibirToastCadastro("Apenas administradores podem cadastrar códigos.", "erro");
        return;
    }

    const inputCodigo = document.getElementById("inputCodigoNovo");
    const hiddenId = document.getElementById("hdnSolicitacaoIdCodigo");
    const id = Number(hiddenId?.value);
    const codigo = String(window.codigoNovoPendente || inputCodigo?.value || "")
        .replace(/\D/g, "")
        .slice(0, 9);

    if (!Number.isSafeInteger(id) || id <= 0) {
        exibirToastCadastro("Identificador da solicitação inválido.", "erro");
        return;
    }

    if (!/^\d{9}$/.test(codigo)) {
        exibirToastCadastro("Informe um código com exatamente 9 dígitos numéricos.", "erro");
        if (inputCodigo) {
            inputCodigo.focus();
            inputCodigo.style.borderColor = "#dc2626";
            inputCodigo.style.boxShadow = "0 0 0 3px rgba(220,38,38,0.10)";
            setTimeout(() => {
                inputCodigo.style.borderColor = "";
                inputCodigo.style.boxShadow = "";
            }, 2000);
        }
        return;
    }

    window.codigoNovoProcessando = true;
    window.codigoNovoPendente = codigo;

    const solicitacaoLocal = Array.isArray(solicitacoesOriginais)
        ? solicitacoesOriginais.find(item => String(item.id) === String(id))
        : null;

    const numeroSolicitacao =
        solicitacaoLocal?.numerosolicitacao ||
        solicitacaoLocal?.numero_solicitacao ||
        solicitacaoLocal?.numeroSolicitacao ||
        "---";

    fecharModalConfirmarCodigo();
    fecharModalCodigoNovo();

    requestAnimationFrame(() => {
        mostrarLoadingOverlay(
            "Criando código...",
            "Processando a criação do código e adicionando a chapa ao banco de cadastro."
        );
    });

    try {
        const resultado = await apiJson(`/api/solicitacoes/${id}/codigo`, {
            method: "PATCH",
            body: JSON.stringify({ codigo })
        });

        const solicitacaoAtualizada = resultado?.solicitacao || {};
        const numeroFinal =
            solicitacaoAtualizada?.numerosolicitacao ||
            solicitacaoAtualizada?.numero_solicitacao ||
            solicitacaoAtualizada?.numeroSolicitacao ||
            numeroSolicitacao;

        const indice = Array.isArray(solicitacoesOriginais)
            ? solicitacoesOriginais.findIndex(item => String(item.id) === String(id))
            : -1;

        if (indice !== -1) {
            solicitacoesOriginais[indice] = {
                ...solicitacoesOriginais[indice],
                ...solicitacaoAtualizada
            };
        }

        await carregarDados();
        esconderLoadingOverlay();

        exibirToastCadastro(
            `Código ${codigo} criado com sucesso e adicionado no registro de chapas segundo a solicitação nº ${numeroFinal}.`,
            "sucesso"
        );
    } catch (error) {
        console.error("Erro ao salvar código novo:", error);
        esconderLoadingOverlay();

        exibirToastCadastro(`Erro ao salvar código: ${error.message}`, "erro");
    } finally {
        window.codigoNovoProcessando = false;
    }
}

function popularFiltrosHistorico() {
    if (!solicitacoesOriginais || solicitacoesOriginais.length === 0) return;

    const materiais = [...new Set(solicitacoesOriginais.map(s => s.material).filter(Boolean))];
    const dimensoes = [...new Set(solicitacoesOriginais.map(s =>
        `${s.bitola} mm x ${s.largura} mm x ${s.comprimento} mm`
    ))];
    const solicitantes = [...new Set(solicitacoesOriginais.map(s => s.email_solicitante).filter(Boolean))];
    const decisoes = [...new Set(solicitacoesOriginais.map(s => s.decisao).filter(Boolean))];
    const status = [...new Set(solicitacoesOriginais.map(s => s.status || 'Pendente'))];

    preencherSelect('filtroMat', materiais);
    preencherSelect('filtroDim', dimensoes);
    preencherSelect('filtroSol', solicitantes);
    preencherSelect('filtroDec', decisoes);
    preencherSelect('filtroStat', status);
}

function preencherSelect(id, lista) {
    const select = document.getElementById(id);
    if (!select) return;

    select.innerHTML = '<option value="">Todos</option>';

    lista.sort().forEach(valor => {
        const option = document.createElement('option');
        option.value = valor.toLowerCase();
        option.textContent = valor;
        select.appendChild(option);
    });
}

// ✅ Mantenha APENAS estas — remova os blocos "SOBRESCREVER" acima delas
function limparFiltrosChapas() {
    document.getElementById('filtroChapasCodigo').value = '';
    document.getElementById('filtroChapasMaterial').value = '';
    document.getElementById('filtroChapasBitola').value = '';
    document.getElementById('filtroChapasLargura').value = '';
    document.getElementById('filtroChapasComprimento').value = '';
    filtrarTabelaChapas();
}

function limparFiltrosBobinas() {
    document.getElementById('filtroBobinasCodigo').value = '';
    document.getElementById('filtroBobinasMaterial').value = '';
    document.getElementById('filtroBobinasBitola').value = '';
    document.getElementById('filtroBobinasLargura').value = '';
    filtrarTabelaBobinas();
}

document.addEventListener('click', function(e) {
    const btn = e.target.closest('.btn-ver-motivo-minhas');
    if (btn) {
        const texto = btn.getAttribute('data-texto');
        const tipo  = btn.getAttribute('data-tipo');
        verMotivo(texto, '', tipo);
    }
});

// Fechar modais com ESC
document.addEventListener('keydown', function(e) {
    if (e.key !== 'Escape') return;

    const loginModal = document.getElementById('login-modal');

    // Se o modal de login estiver aberto, volta para o welcome em vez de fechar
    if (loginModal && loginModal.classList.contains('open')) {
        fecharLogin();
        return; // ← não executa o restante
    }

    // Fecha todos os outros modais normalmente
    document.querySelectorAll('.modal-overlay.open').forEach(m => m.classList.remove('open'));
    document.querySelectorAll('.modal-overlay').forEach(m => {
        if (m.style.display === 'flex') m.style.display = 'none';
    });

    // Limpa variáveis do modal de exclusão
    _deletarTabela = null;
    _deletarId     = null;
});

// ===== MODAL DE EDIÇÃO DE SOLICITAÇÃO =====

function abrirModalEdicao(id) {
    const sol = solicitacoesOriginais.find(s => s.id == id || s.numero_solicitacao == id);
    if (!sol) return;

    document.getElementById('editId').value          = sol.id;
    document.getElementById('editMaterial').value    = sol.material     || '';
    document.getElementById('editBitola').value      = sol.bitola       || '';
    document.getElementById('editLargura').value     = sol.largura      || '';
    document.getElementById('editComprimento').value = sol.comprimento  || '';
    document.getElementById('modalEdicao').classList.add('open');
}

function fecharModalEdicao() {
    document.getElementById('modalEdicao').classList.remove('open');
    document.getElementById('formEdicao').reset();
}

async function salvarEdicao(event) {
    if (event) event.preventDefault();

    if (typeof gerenteLogado !== 'undefined' && gerenteLogado !== true) {
        mostrarToastEdicao(
            'Apenas administradores podem editar solicitações.',
            'erro'
        );
        return;
    }

    const btnSalvar = document.querySelector('#modalEdicao .modal-btn-primary');

    const id = Number(document.getElementById('editId').value);

    const material = document
        .getElementById('editMaterial')
        .value
        .trim();

    const bitola = parseFloat(
        String(document.getElementById('editBitola').value || '')
            .trim()
            .replace(/\s+/g, '')
            .replace(',', '.')
    );

    const largura = Number(
        document.getElementById('editLargura').value
    );

    const comprimento = Number(
        document.getElementById('editComprimento').value
    );

    if (!Number.isSafeInteger(id) || id <= 0) {
        mostrarToastEdicao(
            'Identificador da solicitação inválido.',
            'erro'
        );
        return;
    }

    const solicitacaoAtual = solicitacoesOriginais.find(
        item => String(item.id) === String(id)
    );

    if (!solicitacaoAtual) {
        mostrarToastEdicao(
            'Solicitação não encontrada na tela.',
            'erro'
        );
        return;
    }

    if (String(solicitacaoAtual.status).trim().toUpperCase() !== 'PENDENTE') {
        mostrarToastEdicao(
            'Somente solicitações pendentes podem ser editadas.',
            'erro'
        );
        return;
    }

    if (!material) {
        mostrarToastEdicao(
            'Selecione um material válido.',
            'erro'
        );
        return;
    }

    if (!Number.isFinite(bitola) || bitola <= 0) {
        mostrarToastEdicao(
            'Informe uma bitola válida maior que zero.',
            'erro'
        );
        return;
    }

    if (!Number.isFinite(largura) || largura <= 0) {
        mostrarToastEdicao(
            'Informe uma largura válida maior que zero.',
            'erro'
        );
        return;
    }

    if (!Number.isFinite(comprimento) || comprimento <= 0) {
        mostrarToastEdicao(
            'Informe um comprimento válido maior que zero.',
            'erro'
        );
        return;
    }

    try {
        if (btnSalvar) {
            btnSalvar.disabled = true;
            btnSalvar.innerHTML = '<span class="spinner"></span> Salvando...';
        }

        const resultado = await apiJson(`/api/solicitacoes/${id}`, {
            method: 'PUT',
            body: JSON.stringify({
                material,
                bitola,
                largura,
                comprimento
            })
        });

        const atualizada = resultado.solicitacao || {};

        const dadosAtualizados = {
            ...solicitacaoAtual,
            ...atualizada,
            id,
            material,
            bitola,
            largura,
            comprimento
        };

        const indice = solicitacoesOriginais.findIndex(
            item => String(item.id) === String(id)
        );

        if (indice !== -1) {
            solicitacoesOriginais[indice] = dadosAtualizados;
        }

        const linhas = document.querySelectorAll('#tabelaMinhasSolicitacoes tr');

        linhas.forEach(function (linha) {
            const botaoEditar = linha.querySelector('button[onclick*="abrirModalEdicao"]');

            if (!botaoEditar) return;

            const onclick = botaoEditar.getAttribute('onclick') || '';
            const match = onclick.match(/abrirModalEdicao\((['"]?)([^'")]+)\1\)/);

            if (!match) return;

            if (String(match[2]) !== String(id)) return;

            const colunas = linha.querySelectorAll('td');

            if (colunas[2]) {
                colunas[2].textContent = material;
            }

            if (colunas[3]) {
                colunas[3].textContent = `${bitola.toString().replace('.', ',')} x ${largura} x ${comprimento}`;
            }
        });

        fecharModalEdicao();

        mostrarToastEdicao(
            'Solicitação atualizada.',
            'sucesso'
        );
    } catch (error) {
        console.error(
            'Erro ao atualizar a solicitação:',
            error
        );

        mostrarToastEdicao(
            'Erro ao salvar: ' + error.message,
            'erro'
        );
    } finally {
        if (btnSalvar) {
            btnSalvar.disabled = false;
            btnSalvar.innerHTML = '<i class="fas fa-save"></i> Salvar Alterações';
        }
    }
}

// Função auxiliar de toast para o modal de edição
function mostrarToastEdicao(mensagem, tipo) {
    const cor = tipo === 'sucesso' ? '#27ae60' : '#e74c3c';
    const toast = document.createElement('div');
    toast.style.cssText = `
        position: fixed; top: 24px; left: 50%; transform: translateX(-50%);
        z-index: 99999; background: ${cor}; color: #fff; border-radius: 10px;
        padding: 12px 24px; font-family: Inter, sans-serif; font-size: 0.88rem;
        box-shadow: 0 8px 24px rgba(0,0,0,0.35); white-space: nowrap;
    `;
    toast.textContent = mensagem;
    document.body.appendChild(toast);
    setTimeout(() => toast.remove(), 4000);
}

function baixarChapas() {

    const linhas = document.querySelectorAll("#tabelaChapasBotao tr");
    let csv = "Código,Material,Bitola (mm),Largura (mm),Comprimento (mm)\n";

    linhas.forEach(linha => {
        const colunas = linha.querySelectorAll("td");
        if (colunas.length > 0) {
            let dados = [];
            colunas.forEach((col, index) => {
                if (index < 5) { // ignora coluna de botão se existir
                    dados.push('"' + col.innerText.trim() + '"');
                }
            });
            csv += dados.join(",") + "\n";
        }
    });

    gerarDownload(csv, "chapas_cadastradas.csv");
}

function baixarBobinas() {

    const linhas = document.querySelectorAll("#tabelaBobinasBotao tr");
    let csv = "Código,Material,Bitola (mm),Largura (mm)\n";

    linhas.forEach(linha => {
        const colunas = linha.querySelectorAll("td");
        if (colunas.length > 0) {
            let dados = [];
            colunas.forEach((col, index) => {
                if (index < 4) {
                    dados.push('"' + col.innerText.trim() + '"');
                }
            });
            csv += dados.join(",") + "\n";
        }
    });

    gerarDownload(csv, "bobinas_cadastradas.csv");
}

function gerarDownload(conteudo, nomeArquivo) {

    const blob = new Blob([conteudo], { type: "text/csv;charset=utf-8;" });
    const link = document.createElement("a");

    link.href = URL.createObjectURL(blob);
    link.download = nomeArquivo;
    link.style.display = "none";

    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
}

    // ═══════════════════════════════════════════════════════════════
    // PERSISTÊNCIA DE FILTROS VIA sessionStorage
    // Os filtros são mantidos ao trocar de aba e durante toda a sessão.
    // São limpos APENAS quando o usuário clica nos botões LIMPAR FILTRO
    // ou quando o site é fechado (sessionStorage é apagado ao fechar).
    // ═══════════════════════════════════════════════════════════════

    const FILTROS_IDS = [
        // Chapas
        'filtroChapasCodigo', 'filtroChapasMaterial', 'filtroChapasBitola',
        'filtroChapasLargura', 'filtroChapasComprimento',
        // Bobinas
        'filtroBobinasCodigo', 'filtroBobinasMaterial', 'filtroBobinasBitola',
        'filtroBobinasLargura',
        // Histórico
        'filtroMat', 'filtroDim', 'filtroSol', 'filtroDec',
        'filtroStat', 'filtroAcao', 'filtroCodigo',
        // Minhas Solicitações
        'filtroEmailMinhas',
        // Gráficos
        'filtroAnoVolume', 'filtroMesVolume'
    ];

    // IDs dos inputs de texto do Histórico (sem ID próprio, usam posição)
    const HISTORICO_INPUT_KEYS = [
        'hist_input_numero', 'hist_input_data', 'hist_input_motivo'
    ];

    // ── Salvar valor de um campo no sessionStorage ──────────────────
    function salvarFiltro(chave, valor) {
        sessionStorage.setItem('filtro_' + chave, valor);
    }

    // ── Restaurar todos os filtros salvos ───────────────────────────
function restaurarFiltros() {
    // Campos com ID — ignora o filtroEmailMinhas propositalmente
    FILTROS_IDS.forEach(function(id) {
        if (id === 'filtroEmailMinhas') return; // ✅ nunca restaura este campo
        var el = document.getElementById(id);
        if (!el) return;
        var salvo = sessionStorage.getItem('filtro_' + id);
        if (salvo !== null) el.value = salvo;
    });

    // Inputs do Histórico (sem ID – posicionais dentro de #filtros-historico)
    var linhaFiltros = document.getElementById('filtros-historico');
    if (linhaFiltros) {
        var inputs = linhaFiltros.querySelectorAll('input');
        HISTORICO_INPUT_KEYS.forEach(function(chave, idx) {
            var salvo = sessionStorage.getItem('filtro_' + chave);
            if (salvo !== null && inputs[idx]) inputs[idx].value = salvo;
        });
    }

    // ✅ Garante que o sessionStorage do email seja removido de vez
    sessionStorage.removeItem('filtro_filtroEmailMinhas');

    // Reaplicar filtros para refletir os valores restaurados
    filtrarTabelaChapas();
    filtrarTabelaBobinas();
    filtrarTabelaHistorico();
}

// ── Observar mudanças e salvar automaticamente ──────────────────
function registrarListenersDePersistencia() {
    // Campos com ID — ignora o filtroEmailMinhas
    FILTROS_IDS.forEach(function(id) {
        if (id === 'filtroEmailMinhas') return; // ✅ não persiste este campo
        var el = document.getElementById(id);
        if (!el) return;
        ['input', 'change'].forEach(function(evt) {
            el.addEventListener(evt, function() {
                salvarFiltro(id, el.value);
            });
        });
    });

    // Inputs do Histórico (sem ID – posicionais)
    var linhaFiltros = document.getElementById('filtros-historico');
    if (linhaFiltros) {
        var inputs = linhaFiltros.querySelectorAll('input');
        HISTORICO_INPUT_KEYS.forEach(function(chave, idx) {
            if (!inputs[idx]) return;
            ['input', 'keyup'].forEach(function(evt) {
                inputs[idx].addEventListener(evt, function() {
                    salvarFiltro(chave, inputs[idx].value);
                });
            });
        });
    }
}

// ── Limpar sessionStorage para um grupo de filtros ──────────────
function limparSessionFiltros(chaves) {
    chaves.forEach(function(chave) {
        sessionStorage.removeItem('filtro_' + chave);
    });
}

// ═══════════════════════════════════════════════════════════════
// SOBRESCREVER as funções LIMPAR para também apagar sessionStorage
// ═══════════════════════════════════════════════════════════════

// -- Chapas --
var _limparFiltrosChapasOriginal = limparFiltrosChapas;
limparFiltrosChapas = function() {
    limparSessionFiltros([
        'filtroChapasCodigo', 'filtroChapasMaterial', 'filtroChapasBitola',
        'filtroChapasLargura', 'filtroChapasComprimento'
    ]);
    _limparFiltrosChapasOriginal();
};

// -- Bobinas --
var _limparFiltrosBobinasOriginal = limparFiltrosBobinas;
limparFiltrosBobinas = function() {
    limparSessionFiltros([
        'filtroBobinasCodigo', 'filtroBobinasMaterial',
        'filtroBobinasBitola', 'filtroBobinasLargura'
    ]);
    _limparFiltrosBobinasOriginal();
};

// -- Histórico (todos os filtros) --
var _limparTodosFiltrosHistoricoOriginal = limparTodosFiltrosHistorico;
limparTodosFiltrosHistorico = function() {
    limparSessionFiltros([
        'filtroMat', 'filtroDim', 'filtroSol', 'filtroDec',
        'filtroStat', 'filtroAcao', 'filtroCodigo',
        'hist_input_numero', 'hist_input_data', 'hist_input_motivo'
    ]);
    _limparTodosFiltrosHistoricoOriginal();
};

// -- Minhas Solicitações --
var _limparFiltroMinhasOriginal = limparFiltroMinhas;
limparFiltroMinhas = function() {
    limparSessionFiltros(['filtroEmailMinhas']);
    _limparFiltroMinhasOriginal();
};

document.addEventListener('DOMContentLoaded', function () {
    setTimeout(function () {
        registrarListenersDePersistencia();
        limparFiltrosAoIniciar();
        if (typeof hookFiltrosConsumo === 'function') hookFiltrosConsumo();
    }, 500);
});

// ── Zera todos os filtros de Chapas e Bobinas ao iniciar ──
function limparFiltrosAoIniciar() {
    const campos = [
        'filtroChapasCodigo',    'filtroChapasMaterial',
        'filtroChapasBitola',    'filtroChapasLargura',    'filtroChapasComprimento',
        'filtroBobinasCodigo',   'filtroBobinasMaterial',
        'filtroBobinasBitola',   'filtroBobinasLargura'
    ];
    campos.forEach(id => {
        const el = document.getElementById(id);
        if (!el) return;
        if (el.tagName === 'SELECT') el.value = 'Todos';
        else el.value = '';
    });

    // Também limpa o sessionStorage para não reaparecer depois
    const chavesFiltros = [
        'filtroChapasCodigo', 'filtroChapasMaterial', 'filtroChapasBitola',
        'filtroChapasLargura', 'filtroChapasComprimento',
        'filtroBobinasCodigo', 'filtroBobinasMaterial',
        'filtroBobinasBitola', 'filtroBobinasLargura'
    ];
    chavesFiltros.forEach(k => sessionStorage.removeItem(k));
}

// ===== EDITAR CHAPA =====
function abrirModalEditarChapa(id) {
    const chapa = chapasOriginais.find(c => String(c.id) === String(id))
    if (!chapa) {
        console.error('Chapa não encontrada para id:', id)
        return
    }

    document.getElementById('hdnEditarChapaId').value        = chapa.id
    document.getElementById('editarChapaCodigo').value        = chapa.codigo      || ''
    document.getElementById('editarChapaMaterial').value      = chapa.material    || ''
    document.getElementById('editarChapaBitola').value        = chapa.bitola      || ''
    document.getElementById('editarChapaLargura').value       = chapa.largura     || ''
    document.getElementById('editarChapaComprimento').value   = chapa.comprimento || ''
    document.getElementById('modalEditarChapa').classList.add('open')
}

function fecharModalEditarChapa() {
    document.getElementById('modalEditarChapa').classList.remove('open')
}

async function salvarEdicaoChapa() {
    if (!gerenteLogado) {
        exibirToastCadastro(
            'Apenas administradores podem editar chapas.',
            'erro'
        );
        return;
    }

    const id = Number(
        document.getElementById(
            'hdnEditarChapaId'
        )?.value
    );

    const codigo = document
        .getElementById('editarChapaCodigo')
        ?.value.trim();

    const material = document
        .getElementById('editarChapaMaterial')
        ?.value.trim();

    const bitola = Number(
        document.getElementById(
            'editarChapaBitola'
        )?.value
    );

    const largura = Number(
        document.getElementById(
            'editarChapaLargura'
        )?.value
    );

    const comprimento = Number(
        document.getElementById(
            'editarChapaComprimento'
        )?.value
    );

    if (
        !Number.isSafeInteger(id) ||
        id <= 0 ||
        !codigo ||
        !material ||
        !Number.isFinite(bitola) ||
        bitola <= 0 ||
        !Number.isInteger(largura) ||
        largura <= 0 ||
        !Number.isInteger(comprimento) ||
        comprimento <= 0
    ) {
        exibirToastCadastro(
            'Preencha todos os campos corretamente.',
            'erro'
        );
        return;
    }

    try {
        await apiJson(`/api/chapas/${id}`, {
            method: 'PUT',
            body: JSON.stringify({
                codigo,
                material,
                bitola,
                largura,
                comprimento
            })
        });

        fecharModalEditarChapa();

        exibirToastCadastro(
            `Chapa ${codigo} atualizada com sucesso.`,
            'sucesso'
        );

        await carregarDados();
    } catch (error) {
        console.error(
            'Erro ao editar chapa:',
            error
        );

        exibirToastCadastro(
            'Erro ao salvar chapa: ' + error.message,
            'erro'
        );
    }
}

function abrirModalEditarBobina(id) {
    const bobina = bobinasOriginais.find(b => String(b.id) === String(id));
    if (!bobina) return;
    document.getElementById('hdnEditarBobinaId').value = bobina.id;
    document.getElementById('editarBobinaCodigo').value = bobina.codigo;
    document.getElementById('editarBobinaMaterial').value = bobina.material;
    document.getElementById('editarBobinaBitola').value = bobina.bitola;
    document.getElementById('editarBobinaLargura').value = bobina.largura;
    document.getElementById('modalEditarBobina').classList.add('open');
}

function fecharModalEditarBobina() {
    document.getElementById('modalEditarBobina').classList.remove('open');
}

async function salvarEdicaoBobina() {
    if (!gerenteLogado) {
        exibirToastCadastro(
            'Apenas administradores podem editar bobinas.',
            'erro'
        );
        return;
    }

    const id = Number(
        document.getElementById(
            'hdnEditarBobinaId'
        )?.value
    );

    const codigo = document
        .getElementById('editarBobinaCodigo')
        ?.value.trim();

    const material = document
        .getElementById('editarBobinaMaterial')
        ?.value.trim();

    const bitola = Number(
        document.getElementById(
            'editarBobinaBitola'
        )?.value
    );

    const largura = Number(
        document.getElementById(
            'editarBobinaLargura'
        )?.value
    );

    if (
        !Number.isSafeInteger(id) ||
        id <= 0 ||
        !codigo ||
        !material ||
        !Number.isFinite(bitola) ||
        bitola <= 0 ||
        !Number.isInteger(largura) ||
        largura <= 0
    ) {
        exibirToastCadastro(
            'Preencha todos os campos corretamente.',
            'erro'
        );
        return;
    }

    try {
        await apiJson(`/api/bobinas/${id}`, {
            method: 'PUT',
            body: JSON.stringify({
                codigo,
                material,
                bitola,
                largura
            })
        });

        fecharModalEditarBobina();

        exibirToastCadastro(
            `Bobina ${codigo} atualizada com sucesso.`,
            'sucesso'
        );

        await carregarDados();
    } catch (error) {
        console.error(
            'Erro ao editar bobina:',
            error
        );

        exibirToastCadastro(
            'Erro ao salvar bobina: ' + error.message,
            'erro'
        );
    }
}

function configurarColunasAdmin() {
    if (!gerenteLogado) return;

    // Exibe coluna de ações nas chapas
    ['col-acoes-chapas-head', 'col-acoes-chapas-body', 'th-acoes-chapas'].forEach(id => {
        const el = document.getElementById(id);
        if (el) el.style.display = '';
    });

    // Exibe coluna de ações nas bobinas
    ['col-acoes-bobinas-head', 'col-acoes-bobinas-body', 'th-acoes-bobinas'].forEach(id => {
        const el = document.getElementById(id);
        if (el) el.style.display = '';
    });
}

function iniciarRipple() {
    document.querySelectorAll('.welcome-btn').forEach(btn => {
        btn.addEventListener('click', function(e) {
            const ripple   = document.createElement('span');
            const rect     = btn.getBoundingClientRect();
            const size     = Math.max(rect.width, rect.height);
            const x        = e.clientX - rect.left - size / 2;
            const y        = e.clientY - rect.top  - size / 2;

            ripple.classList.add('ripple');
            ripple.style.cssText = `
                width: ${size}px;
                height: ${size}px;
                left: ${x}px;
                top: ${y}px;
            `;

            btn.appendChild(ripple);
            ripple.addEventListener('animationend', () => ripple.remove());
        });
    });
}

document.addEventListener('DOMContentLoaded', iniciarRipple);

function fazerLogout() {
    const token = obterTokenLocal();

    logoutPorInatividade = false;

    if (token) {
        fetch(
            `${API_BASE_URL}/api/auth/logout`,
            {
                method: 'POST',
                headers: {
                    Authorization: `Bearer ${token}`
                },
                keepalive: true
            }
        ).catch(() => {});
    }

    encerrarSessaoLocal();
}

function iniciarBootParticulas() {
    const canvas = document.getElementById('boot-canvas');
    if (!canvas) return () => {};
    const ctx = canvas.getContext('2d');

    canvas.width  = window.innerWidth;
    canvas.height = window.innerHeight;

    const particles = Array.from({ length: 55 }, () => ({
        x: Math.random() * canvas.width,
        y: Math.random() * canvas.height,
        r: Math.random() * 1.4 + 0.4,
        dx: (Math.random() - 0.5) * 0.35,
        dy: (Math.random() - 0.5) * 0.35,
        alpha: Math.random() * 0.4 + 0.1,
    }));

    let animId;
    function draw() {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        particles.forEach(p => {
            ctx.beginPath();
            ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
            ctx.fillStyle = `rgba(220, 30, 30, ${p.alpha})`;
            ctx.fill();
            p.x += p.dx;
            p.y += p.dy;
            if (p.x < 0 || p.x > canvas.width)  p.dx *= -1;
            if (p.y < 0 || p.y > canvas.height) p.dy *= -1;
        });
        animId = requestAnimationFrame(draw);
    }

    draw();
    return () => cancelAnimationFrame(animId);
}

function iniciarBootOverlay() {
    const statusEl = document.getElementById('boot-status-text');

    try {
        const stopParticulas = iniciarBootParticulas();
        window._bootStopParticulas = stopParticulas;
    } catch(e) {}

    const etapas = [
        { texto: 'Iniciando sistema...',    delay: 0 },
        { texto: 'Verificando sessão...',   delay: 800 },
        { texto: 'Carregando interface...', delay: 1600 },
    ];

    window._bootEtapaTimers = [];

    etapas.forEach(({ texto, delay }) => {
        const t = setTimeout(() => {
            const el = document.getElementById('boot-status-text');
            if (!el) return;
            el.style.opacity = '0';
            setTimeout(() => {
                el.style.opacity = '1';
                el.textContent = texto;
            }, 150);
        }, delay);
        window._bootEtapaTimers.push(t);
    });
}

function removerBootOverlay() {
    const overlay = document.getElementById('boot-overlay');
    if (!overlay) return;

    setTimeout(() => {
        if (window._bootStopParticulas) window._bootStopParticulas();
        overlay.classList.add('removendo');
        setTimeout(() => overlay.remove(), 500);
    }, 2500);
}

document.addEventListener('DOMContentLoaded', () => {
    iniciarBootOverlay();
});

// Fecha ao clicar fora
document.addEventListener('click', function (e) {
    const wrap = document.getElementById('infoDecisaoWrap');
    const tooltip = document.getElementById('tooltipInfoDecisao');
    if (wrap && tooltip && !wrap.contains(e.target)) {
        tooltip.style.display = 'none';
    }
});

// ============================================================
//  CONSUMO DE CHAPAS — Heatmap / Ranking / Obsoletas / Upload
// ============================================================

let consumoDados = [];          // dados brutos do Supabase
let consumoCarregado = false;   // flag para carregar só uma vez

async function inicializarConsumo() {
    exibirBotaoUploadSeGerente();

    if (consumoCarregado) {
        popularFiltrosFabricaConsumo();
        renderizarConsumo();
        popularFiltroRecorrente();
        renderizarTendenciaRecorrente();
        return;
    }

    await carregarConsumo();
}

async function carregarConsumo() {
    try {
        const rotaConsumo =
            obterTokenLocal()
                ? '/api/consumo-chapas'
                : '/api/public/consumo-chapas';

        const dados = await apiJson(rotaConsumo);

        consumoDados = Array.isArray(dados) ? dados : [];
        consumoCarregado = true;

        preencherFiltroAnoConsumo();
        popularFiltrosFabricaConsumo();
        renderizarConsumo();
        popularFiltroChapas();
        popularFiltroRecorrente();
        initCardTendenciaRecorrente();
        renderizarTendenciaRecorrente();
        exibirBotaoUploadSeGerente();
    } catch (error) {
        console.error('Erro ao carregar consumo:', error);
        consumoDados = [];
        consumoCarregado = false;
    }
}

// ---------- Preenche select de anos ----------
function preencherFiltroAnoConsumo() {
    const anos = [
        ...new Set(
            consumoDados
                .map(r => r.data_sol?.slice(0, 4))
                .filter(Boolean)
        )
    ].sort().reverse();

    const sel = document.getElementById('filtro-consumo-ano');
    if (!sel) return;

    sel.innerHTML = `<option value="">Todos</option>`;
    anos.forEach(a => {
        sel.innerHTML += `<option value="${a}">${a}</option>`;
    });
}

function normalizarNomeFabrica(valor) {
    return String(valor ?? '')
        .trim()
        .replace(/\s+/g, ' ')
        .toLocaleUpperCase('pt-BR');
}

function formatarNomeFabrica(valor) {
    const nomeNormalizado = normalizarNomeFabrica(valor);

    if (!nomeNormalizado) {
        return '';
    }

    const conectivos = new Set([
        'DA',
        'DAS',
        'DE',
        'DO',
        'DOS',
        'E'
    ]);

    return nomeNormalizado
        .split(' ')
        .map((palavra, indice) => {
            if (/^[IVXLCDM]+$/.test(palavra)) {
                return palavra;
            }

            if (
                indice > 0 &&
                conectivos.has(palavra)
            ) {
                return palavra.toLocaleLowerCase(
                    'pt-BR'
                );
            }

            const minuscula =
                palavra.toLocaleLowerCase('pt-BR');

            return (
                minuscula
                    .charAt(0)
                    .toLocaleUpperCase('pt-BR') +
                minuscula.slice(1)
            );
        })
        .join(' ');
}

function obterFabricasConsumo() {
    const base =
        Array.isArray(consumoDados)
            ? consumoDados
            : [];

    return [
        ...new Set(
            base
                .map(row =>
                    normalizarNomeFabrica(
                        row?.fabrica
                    )
                )
                .filter(Boolean)
        )
    ].sort((a, b) =>
        formatarNomeFabrica(a).localeCompare(
            formatarNomeFabrica(b),
            'pt-BR'
        )
    );
}

function preencherSelectFabricaConsumo(
    selectId
) {
    const select =
        document.getElementById(selectId);

    if (!select) {
        return;
    }

    const valorAtual =
        normalizarNomeFabrica(
            select.value
        );

    const fabricas =
        obterFabricasConsumo();

    select.innerHTML =
        '<option value="">Todas as fábricas</option>';

    fabricas.forEach(fabrica => {
        const option =
            document.createElement('option');

        option.value = fabrica;

        option.textContent =
            formatarNomeFabrica(fabrica);

        select.appendChild(option);
    });

    if (
        valorAtual &&
        fabricas.includes(valorAtual)
    ) {
        select.value = valorAtual;
    } else {
        select.value = '';
    }
}

function popularFiltrosFabricaConsumo() {
    preencherSelectFabricaConsumo(
        'filtro-consumo-fabrica'
    );

    preencherSelectFabricaConsumo(
        'filtro-tendencia-fabrica'
    );
}

// ---------- Filtragem dos dados ----------
function filtrarDadosConsumo() {
    const fabrica = document.getElementById('filtro-consumo-fabrica')?.value;
    const ano = document.getElementById('filtro-consumo-ano')?.value;
    const mes = document.getElementById('filtro-consumo-mes')?.value;

    if (chapasSelConsumo.has('nenhuma')) return [];

    const filtrarCodigos = chapasSelConsumo.size > 0;

    return consumoDados.filter(r => {
        const d = r.data_sol;
        if (!d) return false;

        const okFab = !fabrica || r.fabrica?.toUpperCase() === fabrica.toUpperCase();
        const okAno = !ano || d.startsWith(ano);
        const okMes = !mes || d.slice(5, 7) === mes;
        const okCod = !filtrarCodigos || chapasSelConsumo.has(r.codigo_chapa);

        return okFab && okAno && okMes && okCod;
    });
}

// ---------- Renderização principal ----------
function renderizarConsumo() {
    const dados =
        filtrarDadosConsumo();

    const metrica =
        obterMetricaConsumoAtual();

    const configMetrica =
        obterConfigMetricaConsumo(
            metrica
        );

    const topN = parseInt(
        document.getElementById(
            'filtro-consumo-top'
        )?.value || '15',
        10
    );

    const mesesSet =
        new Set();

    const agregado = {};

    dados.forEach(r => {
        if (
            !r?.data_sol ||
            !r?.codigo_chapa
        ) {
            return;
        }

        const mesAno =
            r.data_sol.slice(0, 7);

        const cod =
            String(
                r.codigo_chapa
            ).trim();

        const qtd =
            Number(
                r.quantidade || 0
            );

        const kg =
            Number(
                r.quantidade_kg || 0
            );

        if (!cod) {
            return;
        }

        mesesSet.add(mesAno);

        if (!agregado[cod]) {
            agregado[cod] = {};
        }

        if (
            !agregado[cod][mesAno]
        ) {
            agregado[cod][mesAno] = {
                qtd: 0,
                kg: 0,
                freq: 0
            };
        }

        agregado[cod][mesAno].qtd +=
            qtd;

        agregado[cod][mesAno].kg +=
            kg;

        agregado[cod][mesAno].freq +=
            1;
    });

    const meses =
        [...mesesSet].sort();

    const totais =
        Object.entries(agregado)
            .map(
                ([cod, mmap]) => {
                    const total =
                        Object.values(mmap)
                            .reduce(
                                (soma, valor) =>
                                    soma +
                                    obterValorAgregadoConsumo(
                                        valor,
                                        metrica
                                    ),
                                0
                            );

                    return {
                        cod,
                        total,
                        mmap
                    };
                }
            )
            .filter(
                item =>
                    item.total > 0
            )
            .sort(
                (a, b) =>
                    b.total - a.total
            );

    const topCodigos =
        topN > 0
            ? totais.slice(
                0,
                topN
            )
            : totais;

    const totalRegistros =
        dados.length;

    const topChapa =
        totais[0]?.cod || '-';

    const codigosAtivos =
        totais.length;

    const mediaGeral =
        totais.length
            ? totais.reduce(
                (soma, item) =>
                    soma +
                    item.total,
                0
            ) /
            totais.length
            : 0;

    const obsoletasArr =
        totais.filter(
            item =>
                item.total <
                    mediaGeral &&
                item.total > 0
        );

    const elTotal =
        document.getElementById(
            'kpi-consumo-total'
        );

    const elTop =
        document.getElementById(
            'kpi-consumo-top'
        );

    const elCodigos =
        document.getElementById(
            'kpi-consumo-codigos'
        );

    const elObsoletas =
        document.getElementById(
            'kpi-consumo-obsoletas'
        );

    if (elTotal) {
        elTotal.setAttribute(
            'data-val',
            totalRegistros
        );

        elTotal.innerText =
            totalRegistros
                .toLocaleString(
                    'pt-BR'
                );
    }

    if (elTop) {
        elTop.innerText =
            topChapa;
    }

    if (elCodigos) {
        elCodigos.innerText =
            codigosAtivos
                .toLocaleString(
                    'pt-BR'
                );
    }

    if (elObsoletas) {
        elObsoletas.innerText =
            obsoletasArr.length
                .toLocaleString(
                    'pt-BR'
                );
    }

    const subtitleEl =
        document.getElementById(
            'heatmap-subtitle'
        );

    if (subtitleEl) {
        subtitleEl.textContent =
            `Top ${topCodigos.length} chapas · ` +
            `${meses.length} períodos · ` +
            `intensidade por ${configMetrica.labelIntensidade}`;
    }

    renderizarHeatmap(
        topCodigos,
        meses,
        metrica
    );

    renderizarRanking(
        totais.slice(0, 15),
        metrica
    );

    renderizarObsoletas(
        obsoletasArr,
        mediaGeral
    );

    if (
        typeof popularFiltroRecorrente ===
        'function'
    ) {
        popularFiltroRecorrente();
    }

    if (
        typeof renderizarTendenciaRecorrente ===
        'function'
    ) {
        renderizarTendenciaRecorrente();
    }
}

// ---------- HEATMAP ----------
function renderizarHeatmap(
    topCodigos,
    meses,
    metrica
) {
    const container =
        document.getElementById(
            'heatmap-container'
        );

    if (!container) {
        return;
    }

    if (
        !topCodigos.length ||
        !meses.length
    ) {
        container.innerHTML = `
            <div
                style="
                    text-align:center;
                    padding:60px 20px;
                    color:#94a3b8;
                "
            >
                <i
                    class="fas fa-fire"
                    style="
                        font-size:2rem;
                        margin-bottom:12px;
                        display:block;
                        opacity:0.3;
                    "
                ></i>
                Nenhum dado para exibir com os filtros selecionados.
            </div>
        `;

        return;
    }

    const configMetrica =
        obterConfigMetricaConsumo(
            metrica
        );

    const maxVal =
        Math.max(
            ...topCodigos.flatMap(
                item =>
                    meses.map(
                        mes =>
                            obterValorAgregadoConsumo(
                                item.mmap[mes],
                                metrica
                            )
                    )
            )
        ) || 1;

    const mesesNomes = [
        'Jan',
        'Fev',
        'Mar',
        'Abr',
        'Mai',
        'Jun',
        'Jul',
        'Ago',
        'Set',
        'Out',
        'Nov',
        'Dez'
    ];

    const formatMes = iso => {
        const [ano, mes] =
            iso.split('-');

        return (
            `${mesesNomes[
                parseInt(mes, 10) - 1
            ]}/${ano.slice(2)}`
        );
    };

    const CELL_W = 56;
    const CELL_H = 34;
    const COD_W = 100;
    const PAD = 2;

    let html =
        `<div style="font-family:inherit;">`;

    html += `
        <div
            style="
                display:flex;
                padding-left:${COD_W}px;
                margin-bottom:${PAD}px;
                gap:${PAD}px;
            "
        >
    `;

    meses.forEach(mes => {
        html += `
            <div
                style="
                    width:${CELL_W}px;
                    flex-shrink:0;
                    text-align:center;
                    font-size:0.65rem;
                    font-weight:700;
                    color:#94a3b8;
                    text-transform:uppercase;
                    letter-spacing:0.04em;
                    padding-bottom:4px;
                "
            >
                ${formatMes(mes)}
            </div>
        `;
    });

    html += `</div>`;

    topCodigos.forEach(
        (item, idx) => {
            const isEven =
                idx % 2 === 0;

            html += `
                <div
                    style="
                        display:flex;
                        gap:${PAD}px;
                        margin-bottom:${PAD}px;
                        align-items:center;
                    "
                >
            `;

            html += `
                <div
                    data-heatmap-cod="${item.cod}"
                    style="
                        width:${COD_W}px;
                        flex-shrink:0;
                        font-size:0.72rem;
                        font-weight:600;
                        color:#334155;
                        text-align:left;
                        white-space:nowrap;
                        overflow:hidden;
                        text-overflow:ellipsis;
                        background:${
                            isEven
                                ? '#f8fafc'
                                : '#ffffff'
                        };
                        border-radius:6px 0 0 6px;
                        padding:6px 6px;
                        line-height:1.3;
                        cursor:pointer;
                    "
                    onmouseenter="this.style.color='#e60000';"
                    onmouseleave="this.style.color='#334155';"
                >
                    ${item.cod}
                </div>
            `;

            meses.forEach(mes => {
                const valor =
                    obterValorAgregadoConsumo(
                        item.mmap[mes],
                        metrica
                    );

                const ratio =
                    valor / maxVal;

                const alpha =
                    valor === 0
                        ? 0
                        : Math.max(
                            0.07,
                            ratio
                        );

                const bg =
                    valor === 0
                        ? '#f8fafc'
                        : `rgba(230,0,0,${alpha.toFixed(2)})`;

                const textColor =
                    alpha > 0.5
                        ? '#fff'
                        : (
                            valor === 0
                                ? '#d1d5db'
                                : '#0f172a'
                        );

                const valorFormatado =
                    valor === 0
                        ? '—'
                        : formatarValorConsumo(
                            valor,
                            metrica
                        );

                const label =
                    valor === 0
                        ? '·'
                        : valorFormatado;

                html += `
                    <div
                        data-heatmap-cel
                        data-cod="${item.cod}"
                        data-mes="${formatMes(mes)}"
                        data-val="${valorFormatado}"
                        data-metrica="${configMetrica.labelTooltip}"
                        style="
                            width:${CELL_W}px;
                            height:${CELL_H}px;
                            flex-shrink:0;
                            background:${bg};
                            border-radius:6px;
                            display:flex;
                            align-items:center;
                            justify-content:center;
                            font-size:0.65rem;
                            font-weight:700;
                            color:${textColor};
                            cursor:pointer;
                            transition:
                                transform 0.15s,
                                box-shadow 0.15s;
                            border:1px solid ${
                                valor === 0
                                    ? '#f1f5f9'
                                    : 'transparent'
                            };
                        "
                        onmouseenter="
                            this.style.transform='scale(1.12)';
                            this.style.boxShadow='0 4px 12px rgba(0,0,0,0.15)';
                            this.style.zIndex='10';
                            this.style.position='relative';
                        "
                        onmouseleave="
                            this.style.transform='';
                            this.style.boxShadow='';
                            this.style.zIndex='';
                            this.style.position='';
                        "
                    >
                        ${label}
                    </div>
                `;
            });

            const totalLinha =
                Object.values(
                    item.mmap
                ).reduce(
                    (soma, valor) =>
                        soma +
                        obterValorAgregadoConsumo(
                            valor,
                            metrica
                        ),
                    0
                );

            html += `
                <div
                    style="
                        width:52px;
                        flex-shrink:0;
                        text-align:center;
                        font-size:0.68rem;
                        font-weight:800;
                        color:#e60000;
                        background:#fff5f5;
                        border-radius:0 6px 6px 0;
                        padding:6px 4px;
                        border-left:2px solid rgba(230,0,0,0.15);
                    "
                >
                    ${formatarValorConsumo(
                        totalLinha,
                        metrica
                    )}
                </div>
            `;

            html += `</div>`;
        }
    );

    html += `</div>`;

    container.innerHTML =
        html;

    container.addEventListener(
        'mouseover',
        function (e) {
            const elCod =
                e.target.closest(
                    '[data-heatmap-cod]'
                );

            if (elCod) {
                const cod =
                    elCod.dataset
                        .heatmapCod;

                const chapaInfo =
                    chapasOriginais?.find(
                        ch =>
                            ch.codigo === cod
                    );

                const conteudo =
                    chapaInfo
                        ? `
                            <div style="font-weight:700;color:#0f172a;margin-bottom:8px;font-size:0.88rem;">
                                <i class="fas fa-hashtag" style="color:#e60000;margin-right:6px;"></i>${cod}
                            </div>

                            <div style="display:grid;grid-template-columns:1fr 1fr;gap:6px;margin-top:4px;">
                                <div>
                                    <span style="color:#94a3b8;font-size:0.72rem;">MATERIAL</span><br>
                                    <strong>${chapaInfo.material}</strong>
                                </div>

                                <div>
                                    <span style="color:#94a3b8;font-size:0.72rem;">BITOLA</span><br>
                                    <strong>${chapaInfo.bitola}mm</strong>
                                </div>

                                <div style="margin-top:4px;">
                                    <span style="color:#94a3b8;font-size:0.72rem;">LARGURA</span><br>
                                    <strong>${chapaInfo.largura}mm</strong>
                                </div>

                                <div style="margin-top:4px;">
                                    <span style="color:#94a3b8;font-size:0.72rem;">COMPRIMENTO</span><br>
                                    <strong>${chapaInfo.comprimento}mm</strong>
                                </div>
                            </div>
                        `
                        : `
                            <div style="font-weight:700;color:#0f172a;">
                                ${cod}
                            </div>

                            <div style="color:#94a3b8;font-size:0.75rem;margin-top:4px;">
                                Chapa não encontrada no cadastro.
                            </div>
                        `;

                mostrarCardHeatmap(
                    e,
                    conteudo,
                    elCod
                );

                return;
            }

            const elCel =
                e.target.closest(
                    '[data-heatmap-cel]'
                );

            if (elCel) {
                const {
                    cod,
                    mes,
                    val,
                    metrica: labelMetrica
                } = elCel.dataset;

                const conteudo = `
                    <div style="font-weight:700;color:#0f172a;margin-bottom:8px;font-size:0.88rem;">
                        <i class="fas fa-hashtag" style="color:#e60000;margin-right:6px;"></i>${cod}
                    </div>

                    <div style="display:grid;grid-template-columns:1fr 1fr;gap:6px;margin-top:4px;">
                        <div>
                            <span style="color:#94a3b8;font-size:0.72rem;">MÊS</span><br>
                            <strong>${mes}</strong>
                        </div>

                        <div>
                            <span style="color:#94a3b8;font-size:0.72rem;">${labelMetrica}</span><br>
                            <strong>${val}</strong>
                        </div>
                    </div>
                `;

                mostrarCardHeatmap(
                    e,
                    conteudo,
                    elCel
                );
            }
        }
    );

    container.addEventListener(
        'mouseleave',
        function () {
            const card =
                document.getElementById(
                    'heatmap-card-flutuante'
                );

            if (card) {
                card.remove();
            }
        }
    );

    container.addEventListener(
        'mouseout',
        function (e) {
            const saindoDe =
                e.target.closest(
                    '[data-heatmap-cel], [data-heatmap-cod]'
                );

            const indoPara =
                e.relatedTarget?.closest(
                    '[data-heatmap-cel], [data-heatmap-cod]'
                );

            if (
                saindoDe &&
                !indoPara
            ) {
                const card =
                    document.getElementById(
                        'heatmap-card-flutuante'
                    );

                if (card) {
                    card.remove();
                }
            }
        }
    );
}

// ---------- RANKING ----------
function renderizarRanking(
    top10,
    metrica
) {
    const el =
        document.getElementById(
            'ranking-consumo'
        );

    if (!el) {
        return;
    }

    if (!top10.length) {
        el.innerHTML = `
            <div
                style="
                    text-align:center;
                    padding:40px 10px;
                    color:#94a3b8;
                    font-size:0.82rem;
                "
            >
                Sem dados
            </div>
        `;

        return;
    }

    const maxVal =
        top10[0].total || 1;

    const medalhas = [
        '🥇',
        '🥈',
        '🥉'
    ];

    const unidade =
        obterUnidadeConsumo(
            metrica,
            null,
            true
        );

    el.innerHTML =
        top10.map(
            (item, i) => {
                const perc =
                    (
                        (
                            item.total /
                            maxVal
                        ) * 100
                    ).toFixed(0);

                const medal =
                    medalhas[i] || '';

                const valorFormatado =
                    formatarValorConsumo(
                        item.total,
                        metrica
                    );

                return `
                    <div
                        data-ranking-item
                        data-cod="${item.cod}"
                        data-total="${item.total}"
                        data-unidade="${unidade}"
                        data-pos="${i + 1}"
                        style="
                            display:flex;
                            flex-direction:column;
                            gap:4px;
                            cursor:pointer;
                        "
                    >
                        <div
                            style="
                                display:flex;
                                align-items:center;
                                gap:8px;
                                justify-content:space-between;
                            "
                        >
                            <div
                                style="
                                    display:flex;
                                    align-items:center;
                                    gap:6px;
                                "
                            >
                                <span
                                    style="
                                        width:22px;
                                        text-align:center;
                                    "
                                >
                                    ${
                                        medal ||
                                        `
                                            <span
                                                style="
                                                    font-size:0.72rem;
                                                    font-weight:800;
                                                    color:#94a3b8;
                                                "
                                            >
                                                ${i + 1}
                                            </span>
                                        `
                                    }
                                </span>

                                <span
                                    style="
                                        font-size:0.78rem;
                                        font-weight:700;
                                        color:#334155;
                                    "
                                >
                                    ${item.cod}
                                </span>
                            </div>

                            <div
                                style="
                                    display:flex;
                                    align-items:center;
                                    gap:6px;
                                "
                            >
                                <span
                                    style="
                                        font-size:0.7rem;
                                        color:#94a3b8;
                                    "
                                >
                                    ${perc}%
                                </span>

                                <span
                                    style="
                                        font-size:0.85rem;
                                        font-weight:800;
                                        color:#0f172a;
                                    "
                                >
                                    ${valorFormatado}
                                </span>

                                <span
                                    style="
                                        font-size:0.65rem;
                                        font-weight:500;
                                        color:#94a3b8;
                                    "
                                >
                                    ${unidade}
                                </span>
                            </div>
                        </div>

                        <div
                            style="
                                height:5px;
                                background:#f1f5f9;
                                border-radius:99px;
                                overflow:hidden;
                            "
                        >
                            <div
                                style="
                                    height:100%;
                                    width:${perc}%;
                                    background:${
                                        i === 0
                                            ? '#e60000'
                                            : i === 1
                                                ? '#f97316'
                                                : i === 2
                                                    ? '#f59e0b'
                                                    : '#94a3b8'
                                    };
                                    border-radius:99px;
                                    transition:
                                        width 0.8s
                                        cubic-bezier(0.16,1,0.3,1);
                                "
                            ></div>
                        </div>
                    </div>
                `;
            }
        ).join('');

    el.querySelectorAll(
        '[data-ranking-item]'
    ).forEach(item => {
        item.addEventListener(
            'mouseenter',
            function (e) {
                const cod =
                    this.dataset.cod;

                const total =
                    Number(
                        this.dataset.total
                    );

                const unidadeAtual =
                    this.dataset.unidade;

                const pos =
                    this.dataset.pos;

                const chapaInfo =
                    chapasOriginais?.find(
                        ch =>
                            ch.codigo === cod
                    );

                const conteudo = `
                    <div
                        style="
                            font-weight:700;
                            color:#0f172a;
                            margin-bottom:10px;
                            font-size:0.88rem;
                            border-bottom:1px solid #f1f5f9;
                            padding-bottom:8px;
                        "
                    >
                        <i
                            class="fas fa-hashtag"
                            style="
                                color:#e60000;
                                margin-right:6px;
                            "
                        ></i>${cod}

                        <span
                            style="
                                float:right;
                                font-size:0.75rem;
                                color:#94a3b8;
                                font-weight:500;
                            "
                        >
                            ${
                                pos === '1'
                                    ? '🥇'
                                    : pos === '2'
                                        ? '🥈'
                                        : pos === '3'
                                            ? '🥉'
                                            : '#' + pos
                            } Ranking
                        </span>
                    </div>

                    <div
                        style="
                            display:grid;
                            grid-template-columns:1fr 1fr;
                            gap:8px;
                        "
                    >
                        <div>
                            <span
                                style="
                                    color:#94a3b8;
                                    font-size:0.70rem;
                                    text-transform:uppercase;
                                    letter-spacing:0.04em;
                                "
                            >
                                Consumo Total
                            </span><br>

                            <strong
                                style="
                                    font-size:1rem;
                                    color:#e60000;
                                "
                            >
                                ${
                                    formatarValorConsumo(
                                        total,
                                        metrica
                                    )
                                } ${unidadeAtual}
                            </strong>
                        </div>

                        <div>
                            <span
                                style="
                                    color:#94a3b8;
                                    font-size:0.70rem;
                                    text-transform:uppercase;
                                    letter-spacing:0.04em;
                                "
                            >
                                Posição
                            </span><br>

                            <strong
                                style="
                                    font-size:1rem;
                                    color:#0f172a;
                                "
                            >
                                #${pos}
                            </strong>
                        </div>

                        ${
                            chapaInfo
                                ? `
                                    <div>
                                        <span style="color:#94a3b8;font-size:0.70rem;text-transform:uppercase;letter-spacing:0.04em">
                                            Material
                                        </span><br>
                                        <strong>${chapaInfo.material}</strong>
                                    </div>

                                    <div>
                                        <span style="color:#94a3b8;font-size:0.70rem;text-transform:uppercase;letter-spacing:0.04em">
                                            Bitola
                                        </span><br>
                                        <strong>${chapaInfo.bitola} mm</strong>
                                    </div>

                                    <div>
                                        <span style="color:#94a3b8;font-size:0.70rem;text-transform:uppercase;letter-spacing:0.04em">
                                            Largura
                                        </span><br>
                                        <strong>${chapaInfo.largura} mm</strong>
                                    </div>

                                    <div>
                                        <span style="color:#94a3b8;font-size:0.70rem;text-transform:uppercase;letter-spacing:0.04em">
                                            Comprimento
                                        </span><br>
                                        <strong>${chapaInfo.comprimento} mm</strong>
                                    </div>
                                `
                                : `
                                    <div
                                        style="
                                            grid-column:1/-1;
                                            font-size:0.72rem;
                                            color:#94a3b8;
                                            margin-top:4px;
                                        "
                                    >
                                        Chapa não encontrada no cadastro.
                                    </div>
                                `
                        }
                    </div>
                `;

                mostrarCardHeatmap(
                    e,
                    conteudo,
                    this
                );
            }
        );

        item.addEventListener(
            'mouseleave',
            function () {
                const card =
                    document.getElementById(
                        'heatmap-card-flutuante'
                    );

                if (card) {
                    card.remove();
                }
            }
        );
    });
}

function renderizarObsoletas(
    obsoletasArr,
    mediaGeral = 0
) {
    const el =
        document.getElementById(
            'lista-obsoletas'
        );

    const badge =
        document.getElementById(
            'badge-obsoletas'
        );

    if (!el) {
        return;
    }

    const metrica =
        obterMetricaConsumoAtual();

    if (!obsoletasArr.length) {
        el.innerHTML = `
            <div
                style="
                    text-align:center;
                    padding:30px;
                    color:#94a3b8;
                    font-size:0.82rem;
                    grid-column:1/-1;
                "
            >
                Nenhuma chapa com baixo consumo no período selecionado.
            </div>
        `;

        if (badge) {
            badge.style.display =
                'none';
        }

        return;
    }

    if (badge) {
        badge.style.display =
            'flex';

        const spanTexto =
            document.getElementById(
                'badge-obsoletas-texto'
            );

        if (spanTexto) {
            spanTexto.textContent =
                `${obsoletasArr.length} ` +
                `código${
                    obsoletasArr.length !== 1
                        ? 's'
                        : ''
                } ` +
                `identificado${
                    obsoletasArr.length !== 1
                        ? 's'
                        : ''
                }`;
        }
    }

    el.innerHTML =
        obsoletasArr
            .slice(0, 60)
            .map(item => {
                const unidade =
                    obterUnidadeConsumo(
                        metrica,
                        item.total
                    );

                return `
                    <div
                        data-obsoleta-item
                        data-cod="${item.cod}"
                        data-total="${item.total}"
                        data-media="${Number(mediaGeral)}"
                        style="
                            display:flex;
                            justify-content:space-between;
                            align-items:center;
                            padding:10px 14px;
                            background:#fffbeb;
                            border:1px solid rgba(245,158,11,0.2);
                            border-radius:10px;
                            cursor:pointer;
                        "
                    >
                        <div
                            style="
                                font-size:0.8rem;
                                font-weight:700;
                                color:#92400e;
                            "
                        >
                            ${item.cod}
                        </div>

                        <div
                            style="
                                font-size:0.68rem;
                                color:#b45309;
                                margin-top:2px;
                            "
                        >
                            ${
                                formatarValorConsumo(
                                    item.total,
                                    metrica
                                )
                            } ${unidade}
                        </div>

                        <i
                            class="fas fa-triangle-exclamation"
                            style="
                                color:#f59e0b;
                                font-size:0.85rem;
                            "
                        ></i>
                    </div>
                `;
            })
            .join('');

    el.querySelectorAll(
        '[data-obsoleta-item]'
    ).forEach(item => {
        item.addEventListener(
            'mouseenter',
            function (e) {
                const cod =
                    this.dataset.cod;

                const total =
                    Number(
                        this.dataset.total
                    );

                const media =
                    Number(
                        this.dataset.media
                    );

                const perc =
                    media > 0
                        ? (
                            (
                                total /
                                media
                            ) * 100
                        ).toFixed(1)
                        : '0.0';

                const chapaInfo =
                    chapasOriginais?.find(
                        ch =>
                            ch.codigo === cod
                    );

                const unidade =
                    obterUnidadeConsumo(
                        metrica,
                        total
                    );

                const conteudo = `
                    <div
                        style="
                            font-weight:700;
                            color:#0f172a;
                            margin-bottom:10px;
                            font-size:0.88rem;
                            border-bottom:1px solid #fef3c7;
                            padding-bottom:8px;
                        "
                    >
                        <i
                            class="fas fa-triangle-exclamation"
                            style="
                                color:#f59e0b;
                                margin-right:6px;
                            "
                        ></i>${cod}

                        <span
                            style="
                                float:right;
                                font-size:0.72rem;
                                background:#fef3c7;
                                color:#b45309;
                                padding:2px 7px;
                                border-radius:99px;
                                font-weight:600;
                            "
                        >
                            Baixo consumo
                        </span>
                    </div>

                    <div
                        style="
                            display:grid;
                            grid-template-columns:1fr 1fr;
                            gap:8px;
                        "
                    >
                        <div>
                            <span
                                style="
                                    color:#94a3b8;
                                    font-size:0.70rem;
                                    text-transform:uppercase;
                                    letter-spacing:0.04em;
                                "
                            >
                                Consumo
                            </span><br>

                            <strong
                                style="
                                    font-size:1rem;
                                    color:#b45309;
                                "
                            >
                                ${
                                    formatarValorConsumo(
                                        total,
                                        metrica
                                    )
                                } ${unidade}
                            </strong>
                        </div>

                        <div>
                            <span
                                style="
                                    color:#94a3b8;
                                    font-size:0.70rem;
                                    text-transform:uppercase;
                                    letter-spacing:0.04em;
                                "
                            >
                                Média Geral
                            </span><br>

                            <strong
                                style="
                                    font-size:1rem;
                                    color:#0f172a;
                                "
                            >
                                ${
                                    formatarValorConsumo(
                                        media,
                                        metrica
                                    )
                                } ${
                                    obterUnidadeConsumo(
                                        metrica,
                                        media
                                    )
                                }
                            </strong>
                        </div>

                        <div
                            style="
                                grid-column:1/-1;
                            "
                        >
                            <span
                                style="
                                    color:#94a3b8;
                                    font-size:0.70rem;
                                    text-transform:uppercase;
                                    letter-spacing:0.04em;
                                "
                            >
                                % da Média
                            </span><br>

                            <div
                                style="
                                    margin-top:4px;
                                    height:6px;
                                    background:#f1f5f9;
                                    border-radius:99px;
                                    overflow:hidden;
                                "
                            >
                                <div
                                    style="
                                        height:100%;
                                        width:${Math.min(
                                            Number(perc),
                                            100
                                        )}%;
                                        background:#f59e0b;
                                        border-radius:99px;
                                        transition:width 0.6s ease;
                                    "
                                ></div>
                            </div>

                            <span
                                style="
                                    font-size:0.72rem;
                                    color:#b45309;
                                    font-weight:700;
                                "
                            >
                                ${perc}% da média
                            </span>
                        </div>

                        ${
                            chapaInfo
                                ? `
                                    <div>
                                        <span style="color:#94a3b8;font-size:0.70rem;text-transform:uppercase;letter-spacing:0.04em">
                                            Material
                                        </span><br>
                                        <strong>${chapaInfo.material}</strong>
                                    </div>

                                    <div>
                                        <span style="color:#94a3b8;font-size:0.70rem;text-transform:uppercase;letter-spacing:0.04em">
                                            Bitola
                                        </span><br>
                                        <strong>${chapaInfo.bitola} mm</strong>
                                    </div>

                                    <div>
                                        <span style="color:#94a3b8;font-size:0.70rem;text-transform:uppercase;letter-spacing:0.04em">
                                            Largura
                                        </span><br>
                                        <strong>${chapaInfo.largura} mm</strong>
                                    </div>

                                    <div>
                                        <span style="color:#94a3b8;font-size:0.70rem;text-transform:uppercase;letter-spacing:0.04em">
                                            Comprimento
                                        </span><br>
                                        <strong>${chapaInfo.comprimento} mm</strong>
                                    </div>
                                `
                                : `
                                    <div
                                        style="
                                            grid-column:1/-1;
                                            font-size:0.72rem;
                                            color:#94a3b8;
                                            margin-top:4px;
                                        "
                                    >
                                        Chapa não encontrada no cadastro
                                    </div>
                                `
                        }
                    </div>

                    <div
                        style="
                            margin-top:10px;
                            font-size:0.72rem;
                            color:#b45309;
                            background:#fef3c7;
                            border-radius:6px;
                            padding:5px 10px;
                        "
                    >
                        ⚠️ Consumo abaixo da média geral do período
                    </div>
                `;

                mostrarCardHeatmap(
                    e,
                    conteudo,
                    this
                );
            }
        );

        item.addEventListener(
            'mouseleave',
            function () {
                const card =
                    document.getElementById(
                        'heatmap-card-flutuante'
                    );

                if (card) {
                    card.remove();
                }
            }
        );
    });
}

// ---------- Limpar filtros ----------
function limparFiltrosConsumo() {
    [
        'filtro-consumo-fabrica',
        'filtro-consumo-fabrica-geral',
        'filtro-consumo-ano',
        'filtro-consumo-mes'
    ].forEach(id => {
        const el =
            document.getElementById(id);

        if (el) {
            el.value = '';
        }
    });

    const top =
        document.getElementById(
            'filtro-consumo-top'
        );

    if (top) {
        top.value = '15';
    }

    const metrica =
        document.getElementById(
            'filtro-consumo-metrica'
        );

    if (metrica) {
        metrica.value =
            'quantidade';
    }

    const recorrente =
        document.getElementById(
            'filtro-consumo-recorrente'
        );

    if (recorrente) {
        recorrente.value = '';
    }

    chapasSelConsumo.clear();

    if (
        typeof popularFiltroChapas ===
        'function'
    ) {
        popularFiltroChapas();
    }

    if (
        typeof popularFiltroRecorrente ===
        'function'
    ) {
        popularFiltroRecorrente();
    }

    renderizarConsumo();
    renderizarTendenciaRecorrente();
}

// ============================================================
//  UPLOAD DE PLANILHA
// ============================================================

let arquivoConsumoSelecionado = null;

function abrirUploadConsumo() {
    // Reseta o input de arquivo para garantir que o evento change
    // sempre dispare, mesmo selecionando o mesmo arquivo novamente
    const inputFile = document.querySelector('#modal-upload-consumo input[type="file"]');
    if (inputFile) inputFile.value = '';

    arquivoConsumoSelecionado = null;
    document.getElementById('modal-upload-consumo').style.display = 'flex';
    document.getElementById('upload-filename').textContent = 'Nenhum arquivo selecionado';
    document.getElementById('upload-resultado').style.display = 'none';
    document.getElementById('upload-progress-wrap').style.display = 'none';
}

function fecharUploadConsumo() {
    document.getElementById('modal-upload-consumo').style.display = 'none';
    arquivoConsumoSelecionado = null;

    // Reseta o input para evitar o bug na próxima abertura
    const inputFile = document.querySelector('#modal-upload-consumo input[type="file"]');
    if (inputFile) inputFile.value = '';
}

function onFileConsumoSelecionado(input) {
    const file = input.files[0];

    if (!file) {
        arquivoConsumoSelecionado = null;
        document.getElementById('upload-filename').textContent = 'Nenhum arquivo selecionado';
        return;
    }

    arquivoConsumoSelecionado = file;
    document.getElementById('upload-filename').textContent = file.name;

    // Reseta resultado e progresso ao selecionar novo arquivo
    document.getElementById('upload-resultado').style.display = 'none';
    document.getElementById('upload-progress-wrap').style.display = 'none';
}

function normalizarNumeroPlanilhaConsumo(
    valor,
    inteiro = false
) {
    if (
        typeof valor === 'number' &&
        Number.isFinite(valor)
    ) {
        return inteiro
            ? Math.trunc(valor)
            : valor;
    }

    let texto =
        String(valor ?? '')
            .trim()
            .replace(/\s+/g, '');

    if (!texto) {
        return 0;
    }

    const possuiVirgula =
        texto.includes(',');

    const possuiPonto =
        texto.includes('.');

    if (
        possuiVirgula &&
        possuiPonto
    ) {
        const ultimaVirgula =
            texto.lastIndexOf(',');

        const ultimoPonto =
            texto.lastIndexOf('.');

        if (
            ultimaVirgula >
            ultimoPonto
        ) {
            texto =
                texto
                    .replace(/\./g, '')
                    .replace(',', '.');
        } else {
            texto =
                texto.replace(/,/g, '');
        }
    } else if (
        possuiVirgula
    ) {
        texto =
            texto.replace(',', '.');
    }

    texto =
        texto.replace(
            /[^0-9.-]/g,
            ''
        );

    const numero =
        Number(texto);

    if (
        !Number.isFinite(numero)
    ) {
        return 0;
    }

    return inteiro
        ? Math.trunc(numero)
        : numero;
}

async function confirmarUploadConsumo() {
    if (
        !arquivoConsumoSelecionado
    ) {
        const resultadoEl =
            document.getElementById(
                'upload-resultado'
            );

        resultadoEl.style.display =
            'block';

        resultadoEl.innerHTML = `
            <div
                style="
                    background:#fef9c3;
                    border:1px solid #fde047;
                    border-radius:10px;
                    padding:14px 16px;
                "
            >
                <div
                    style="
                        font-weight:700;
                        color:#854d0e;
                        margin-bottom:4px;
                    "
                >
                    <i class="fas fa-triangle-exclamation"></i>
                    Atenção
                </div>

                <div
                    style="
                        font-size:0.82rem;
                        color:#713f12;
                    "
                >
                    Selecione um arquivo
                    <strong>.xlsx</strong>
                    antes de importar.
                </div>
            </div>
        `;

        return;
    }

    const progressWrap =
        document.getElementById(
            'upload-progress-wrap'
        );

    const progressBar =
        document.getElementById(
            'upload-progress-bar'
        );

    const progressLabel =
        document.getElementById(
            'upload-progress-label'
        );

    const resultadoEl =
        document.getElementById(
            'upload-resultado'
        );

    const btnConfirmar =
        document.getElementById(
            'btn-confirmar-upload'
        );

    progressWrap.style.display =
        'block';

    resultadoEl.style.display =
        'none';

    btnConfirmar.disabled =
        true;

    progressBar.style.width =
        '10%';

    progressBar.style.background =
        'var(--secondary)';

    progressLabel.textContent =
        'Lendo arquivo...';

    try {
        const buffer =
            await arquivoConsumoSelecionado
                .arrayBuffer();

        const wb =
            XLSX.read(
                buffer,
                {
                    type: 'array',
                    cellDates: true
                }
            );

        const ws =
            wb.Sheets[
                wb.SheetNames[0]
            ];

        const rows =
            XLSX.utils.sheet_to_json(
                ws,
                {
                    defval: '',
                    raw: true
                }
            );

        if (!rows.length) {
            throw new Error(
                'A planilha não possui registros para importar.'
            );
        }

        /*
         * Estrutura esperada atualmente:
         *
         * B = Fábrica
         * C = Código
         * D = Quantidade
         * E = Quantidade em kg
         * F = Data
         *
         * A leitura é feita pelos cabeçalhos,
         * portanto a posição física não fica
         * hardcoded no JavaScript.
         */

        const cabecalhos =
            Object.keys(
                rows[0] || {}
            );

        const colunaKg =
            [
                'Quantidade em kg',
                'Quantidade em KG',
                'Quantidade em Kg'
            ].find(
                nome =>
                    cabecalhos.includes(
                        nome
                    )
            );

        const obrigatorios = [
            'Fábrica',
            'Código',
            'Quantidade',
            'Data'
        ];

        const ausentes =
            obrigatorios.filter(
                nome =>
                    !cabecalhos.includes(
                        nome
                    )
            );

        if (!colunaKg) {
            ausentes.push(
                'Quantidade em kg'
            );
        }

        if (ausentes.length) {
            throw new Error(
                'Colunas obrigatórias não encontradas: ' +
                ausentes.join(', ') +
                '.'
            );
        }

        progressBar.style.width =
            '25%';

        progressLabel.textContent =
            `${rows.length} linhas encontradas. Validando...`;

        const registrosPlanilha = [];

        rows.forEach(row => {
            const fabRaw =
                row['Fábrica'];

            const codRaw =
                row['Código'];

            const qtdRaw =
                row['Quantidade'];

            const kgRaw =
                row[colunaKg];

            const dataRaw =
                row['Data'];

            const cod =
                String(
                    codRaw ?? ''
                )
                    .trim()
                    .padStart(
                        10,
                        '0'
                    );

            if (
                !cod ||
                cod ===
                    '0000000000'
            ) {
                return;
            }

            if (
                !fabRaw ||
                !String(
                    fabRaw
                ).trim()
            ) {
                return;
            }

            const qtd =
                normalizarNumeroPlanilhaConsumo(
                    qtdRaw,
                    true
                );

            const quantidadeKg =
                normalizarNumeroPlanilhaConsumo(
                    kgRaw,
                    false
                );

            let dataSol = null;

            if (
                dataRaw instanceof Date
            ) {
                const dia =
                    String(
                        dataRaw.getDate()
                    ).padStart(
                        2,
                        '0'
                    );

                const mes =
                    String(
                        dataRaw.getMonth() +
                        1
                    ).padStart(
                        2,
                        '0'
                    );

                const ano =
                    dataRaw.getFullYear();

                dataSol =
                    `${ano}-${mes}-${dia}`;
            } else if (dataRaw) {
                const texto =
                    String(dataRaw)
                        .trim();

                const matchBR =
                    texto.match(
                        /^(\d{2})[\/-](\d{2})[\/-](\d{4})$/
                    );

                if (matchBR) {
                    const [
                        ,
                        dia,
                        mes,
                        ano
                    ] = matchBR;

                    dataSol =
                        `${ano}-${mes}-${dia}`;
                } else {
                    const matchISO =
                        texto.match(
                            /^(\d{4})-(\d{2})-(\d{2})/
                        );

                    if (matchISO) {
                        dataSol =
                            texto.slice(
                                0,
                                10
                            );
                    }
                }
            }

            if (!dataSol) {
                return;
            }

            registrosPlanilha.push({
                fabrica:
                    String(
                        fabRaw
                    ).trim(),

                codigo_chapa:
                    cod,

                quantidade:
                    qtd,

                quantidade_kg:
                    quantidadeKg,

                data_sol:
                    dataSol
            });
        });

        if (
            registrosPlanilha.length ===
            0
        ) {
            throw new Error(
                'Nenhum registro válido foi encontrado na planilha.'
            );
        }

        progressBar.style.width =
            '50%';

        progressLabel.textContent =
            `Enviando ${registrosPlanilha.length} registros para o servidor...`;

        const resultadoImportacao =
            await apiJson(
                '/api/consumo-chapas/importar',
                {
                    method: 'POST',
                    body: JSON.stringify({
                        registros:
                            registrosPlanilha
                    })
                }
            );

        if (
            !resultadoImportacao ||
            resultadoImportacao.inseridos ===
                0
        ) {
            progressBar.style.width =
                '100%';

            progressLabel.textContent =
                'Concluído!';

            resultadoEl.style.display =
                'block';

            resultadoEl.innerHTML = `
                <div
                    style="
                        background:#eff6ff;
                        border:1px solid #bfdbfe;
                        border-radius:10px;
                        padding:14px 16px;
                    "
                >
                    <div
                        style="
                            font-weight:700;
                            color:#1d4ed8;
                            margin-bottom:4px;
                        "
                    >
                        <i class="fas fa-circle-info"></i>
                        Nenhum dado novo
                    </div>

                    <div
                        style="
                            font-size:0.82rem;
                            color:#1e40af;
                        "
                    >
                        Todos os
                        <strong>
                            ${registrosPlanilha.length} registros
                        </strong>
                        da planilha já estão no banco de dados.
                        Nenhuma alteração foi feita.
                    </div>
                </div>
            `;

            btnConfirmar.disabled =
                false;

            return;
        }

        progressBar.style.width =
            '100%';

        progressLabel.textContent =
            'Concluído!';

        resultadoEl.style.display =
            'block';

        resultadoEl.innerHTML = `
            <div
                style="
                    background:#f0fdf4;
                    border:1px solid #bbf7d0;
                    border-radius:10px;
                    padding:14px 16px;
                "
            >
                <div
                    style="
                        font-weight:700;
                        color:#16a34a;
                        margin-bottom:4px;
                    "
                >
                    <i class="fas fa-check-circle"></i>
                    Importação concluída!
                </div>

                <div
                    style="
                        font-size:0.82rem;
                        color:#15803d;
                    "
                >
                    <strong>
                        ${resultadoImportacao.inseridos} registros novos
                    </strong>
                    adicionados ao banco.<br>

                    <strong>
                        ${resultadoImportacao.ignorados} registros
                    </strong>
                    já existiam e foram ignorados.
                </div>
            </div>
        `;

        consumoCarregado =
            false;

        await carregarConsumo();

        setTimeout(
            fecharUploadConsumo,
            2500
        );

    } catch (err) {
        console.error(
            'Erro no upload:',
            err
        );

        resultadoEl.style.display =
            'block';

        resultadoEl.innerHTML = `
            <div
                style="
                    background:#fef2f2;
                    border:1px solid #fecaca;
                    border-radius:10px;
                    padding:14px 16px;
                "
            >
                <div
                    style="
                        font-weight:700;
                        color:#dc2626;
                        margin-bottom:4px;
                    "
                >
                    <i class="fas fa-circle-xmark"></i>
                    Erro na importação
                </div>

                <div
                    style="
                        font-size:0.8rem;
                        color:#b91c1c;
                    "
                >
                    ${
                        err.message ||
                        'Erro desconhecido'
                    }
                </div>
            </div>
        `;

        progressBar.style.background =
            '#ef4444';

    } finally {
        btnConfirmar.disabled =
            false;
    }
}

// ---- CARD FLUTUANTE HEATMAP ----
function mostrarCardHeatmap(e, conteudo) {
    // Sempre remove o anterior para medir altura correta do novo conteúdo
    const cardExistente = document.getElementById('heatmap-card-flutuante');
    if (cardExistente) cardExistente.remove();

    const card = document.createElement('div');
    card.id = 'heatmap-card-flutuante';
    card.style.cssText = `
        position: fixed;
        z-index: 9999;
        background: #fff;
        border: 1px solid #e2e8f0;
        border-radius: 12px;
        padding: 12px 16px;
        box-shadow: 0 8px 24px rgba(0,0,0,0.12);
        font-family: inherit;
        font-size: 0.82rem;
        color: #334155;
        pointer-events: none;
        opacity: 0;
        transition: opacity 0.15s;
        min-width: 220px;
        max-width: 280px;
    `;
    card.innerHTML = conteudo;
    document.body.appendChild(card);

    const GAP = 12;
    let x = e.clientX + GAP;
    if (x + 295 > window.innerWidth) x = e.clientX - 295;

    // Mede altura real após estar no DOM com conteúdo correto
    const cardHeight = card.offsetHeight;
    const spaceBelow = window.innerHeight - e.clientY - GAP;

    const y = spaceBelow >= cardHeight
        ? e.clientY + GAP           // abre para baixo
        : e.clientY - cardHeight - GAP; // abre para cima

    card.style.top  = y + 'px';
    card.style.left = x + 'px';
    card.style.opacity = '1';
}

// ← fecharCardHeatmap agora remove completamente (consistente com mouseleave)
function fecharCardHeatmap() {
    const card = document.getElementById('heatmap-card-flutuante');
    if (card) card.remove();
}

function atualizarNomeArquivo(input) {
    const el = document.getElementById('solArquivoNome');
    if (!el) return;
    const files = Array.from(input.files).map(f => f.name).join(', ');
    el.textContent = files ? `📎 ${files}` : '';
}

// Contador de caracteres para rejeição
function atualizarContadorRejeicao(textarea) {
  const len = textarea.value.length;
  const counter = document.getElementById('rejeicao-counter');
  const hint = document.getElementById('rejeicao-min-hint');
  if (counter) {
    counter.textContent = len + ' caractere' + (len !== 1 ? 's' : '');
    counter.style.color = len >= 10 ? '#16a34a' : '#94a3b8';
  }
  if (hint) hint.style.display = len > 0 && len < 10 ? 'inline' : 'none';
}

// Preview em tempo real do código
function atualizarPreviewCodigo(input) {
  const val = input.value.trim().toUpperCase();
  const wrap = document.getElementById('codigo-preview');
  const texto = document.getElementById('codigo-preview-texto');
  if (wrap && texto) {
    if (val.length > 0) {
      wrap.style.display = 'flex';
      texto.textContent = val;
    } else {
      wrap.style.display = 'none';
    }
  }
}

function pedirConfirmacaoCodigo() {
    const input = document.getElementById('inputCodigoNovo');
    const codigo = (input?.value || '').trim().toUpperCase();
    const email = document.getElementById('hdnSolicitacaoEmailCodigo')?.value;

    if (!codigo) {
        if (input) {
            input.focus();
            input.style.borderColor = '#dc2626';
            input.style.boxShadow = '0 0 0 3px rgba(220,38,38,0.1)';
            setTimeout(() => {
                input.style.borderColor = '';
                input.style.boxShadow = '';
            }, 2000);
        }
        return;
    }

    window.codigoNovoPendente = codigo;

    if (input) {
        input.value = codigo;
    }

    document.getElementById('confirm-codigo-texto').textContent = codigo;
    document.getElementById('confirm-email-texto').textContent = email || 'E-mail não informado';
    document.getElementById('modalConfirmarCodigo').classList.add('open');
}

function fecharModalConfirmarCodigo() {
  document.getElementById('modalConfirmarCodigo').classList.remove('open');
}

function mostrarModalSucesso(tipo, titulo, linhas, subtitulo = '') {
  // Remove modal anterior se existir
  const anterior = document.getElementById('modal-notificacao-sistema');
  if (anterior) anterior.remove();

  const isAprovado = tipo === 'aprovado';
  const isReprovado = tipo === 'reprovado';
  const isCodigo   = tipo === 'codigo';
  const isErro     = tipo === 'erro';

  const config = {
    aprovado: {
      cor: '#16a34a', bg: 'rgba(34,197,94,0.08)', borda: 'rgba(34,197,94,0.2)',
      icone: 'fa-circle-check', badge: '✅ APROVADA'
    },
    reprovado: {
      cor: '#dc2626', bg: 'rgba(231,76,60,0.08)', borda: 'rgba(231,76,60,0.2)',
      icone: 'fa-circle-xmark', badge: '❌ REPROVADA'
    },
    codigo: {
      cor: '#2563eb', bg: 'rgba(37,99,235,0.08)', borda: 'rgba(37,99,235,0.2)',
      icone: 'fa-tag', badge: '🏷️ CÓDIGO CRIADO'
    },
    erro: {
      cor: '#d97706', bg: 'rgba(245,158,11,0.08)', borda: 'rgba(245,158,11,0.2)',
      icone: 'fa-triangle-exclamation', badge: '⚠️ ATENÇÃO'
    }
  };

  const c = config[tipo] || config.erro;

  const linhasNormalizadas = Array.isArray(linhas)
    ? linhas
    : (linhas !== undefined && linhas !== null && String(linhas).trim() !== '' ? [String(linhas)] : []);

  const overlay = document.createElement('div');
  overlay.id = 'modal-notificacao-sistema';
  overlay.style.cssText = `
    position: fixed; inset: 0; z-index: 99999;
    background: rgba(15,23,42,0.55);
    backdrop-filter: blur(4px);
    display: flex; align-items: center; justify-content: center;
    padding: 20px;
    animation: fadeIn 0.18s ease both;
  `;

  const linhasHtml = linhasNormalizadas.map(l => `
    <div style="display:flex;align-items:center;gap:10px;padding:8px 0;border-bottom:1px solid rgba(0,0,0,0.05);">
      <i class="fas fa-circle" style="color:${c.cor};font-size:0.3rem;flex-shrink:0;margin-top:1px;"></i>
      <span style="font-size:0.875rem;color:#334155;line-height:1.5;">${l}</span>
    </div>
  `).join('');

  overlay.innerHTML = `
    <div style="
      background: #fff;
      border-radius: 16px;
      box-shadow: 0 24px 64px rgba(0,0,0,0.18), 0 4px 16px rgba(0,0,0,0.08);
      max-width: 420px; width: 100%;
      overflow: hidden;
      animation: slideUpModal 0.22s cubic-bezier(0.16,1,0.3,1) both;
    ">
      <!-- Faixa colorida topo -->
      <div style="background:${c.bg};border-bottom:1px solid ${c.borda};padding:20px 24px;display:flex;align-items:center;gap:14px;">
        <div style="
          width:44px;height:44px;border-radius:12px;
          background:${c.cor}18;border:1px solid ${c.borda};
          display:flex;align-items:center;justify-content:center;
          flex-shrink:0;
        ">
          <i class="fas ${c.icone}" style="color:${c.cor};font-size:1.3rem;"></i>
        </div>
        <div style="flex:1;min-width:0;">
          <div style="font-size:0.65rem;font-weight:800;text-transform:uppercase;letter-spacing:0.1em;color:${c.cor};margin-bottom:3px;">${c.badge}</div>
          <div style="font-size:1rem;font-weight:700;color:#0f172a;line-height:1.3;">${titulo}</div>
        </div>
      </div>

      <!-- Corpo -->
      <div style="padding:20px 24px;">
        ${subtitulo ? `<div style="font-size:0.78rem;color:#64748b;margin-bottom:14px;padding-bottom:14px;border-bottom:1px solid #f1f5f9;">${subtitulo}</div>` : ''}
        <div style="display:flex;flex-direction:column;">
          ${linhasHtml}
        </div>
      </div>

      <!-- Rodapé -->
      <div style="padding:16px 24px 20px;display:flex;justify-content:flex-end;background:#f8fafc;border-top:1px solid #f1f5f9;">
        <button onclick="document.getElementById('modal-notificacao-sistema').remove()" style="
          background:${c.cor};color:#fff;border:none;
          border-radius:8px;padding:9px 24px;
          font-size:0.875rem;font-weight:700;cursor:pointer;
          transition:opacity 0.15s;
          display:flex;align-items:center;gap:8px;
        " onmouseover="this.style.opacity='.85'" onmouseout="this.style.opacity='1'">
          <i class="fas fa-check"></i> OK
        </button>
      </div>
    </div>
  `;

  // Fecha ao clicar fora
  overlay.addEventListener('click', function(e) {
    if (e.target === overlay) overlay.remove();
  });

  document.body.appendChild(overlay);
}

// ============================================================
// BLOCOS DE INTELIGÊNCIA ANALÍTICA — VERSÃO CORRIGIDA
// (sem duplicatas, sem r.codigo_chapa, renderizarConsumo
//  sobrescrito 1 única vez no final do arquivo)
// ============================================================

// ── Utilitários ──────────────────────────────────────────────
function agregarPorCodMes(dados) {
    const agg = {};

    dados.forEach(r => {
        if (
            !r?.data_sol ||
            !r?.codigo_chapa
        ) {
            return;
        }

        const mesAno =
            r.data_sol.slice(
                0,
                7
            );

        const cod =
            String(
                r.codigo_chapa
            ).trim();

        if (!cod) {
            return;
        }

        const qtd =
            Number(
                r.quantidade || 0
            );

        const kg =
            Number(
                r.quantidade_kg || 0
            );

        if (!agg[cod]) {
            agg[cod] = {};
        }

        if (!agg[cod][mesAno]) {
            agg[cod][mesAno] = {
                qtd: 0,
                kg: 0,
                freq: 0
            };
        }

        agg[cod][mesAno].qtd +=
            qtd;

        agg[cod][mesAno].kg +=
            kg;

        agg[cod][mesAno].freq +=
            1;
    });

    return agg;
}

function totalCod(
    codMap,
    meses,
    metrica
) {
    return meses.reduce(
        (soma, mes) =>
            soma +
            obterValorAgregadoConsumo(
                codMap[mes],
                metrica
            ),
        0
    );
}

function mesesDados(dados) {
    return [...new Set(dados.map(r => r.data_sol?.slice(0, 7)).filter(Boolean))].sort();
}

function _tempoRelativo(dataISO) {
  if (!dataISO) return '—';
  const diff  = Date.now() - new Date(dataISO).getTime();
  const meses = Math.floor(diff / (1000 * 60 * 60 * 24 * 30.5));
  if (meses === 0) return 'este mês';
  if (meses === 1) return 'há 1 mês';
  return `há ${meses} meses`;
}

// Fatia segura de meses para cálculo de tendência
function _sliceRecentes(meses) {
  const metade = Math.max(Math.floor(meses.length / 2), 1);
  return meses.slice(-Math.min(3, metade));
}
function _sliceAnteriores(meses) {
  const metade = Math.max(Math.floor(meses.length / 2), 1);
  return meses.slice(-Math.min(6, meses.length), -Math.min(3, metade));
}

function toggleIntelCard(id) {
  const card = document.getElementById(id);
  if (!card) return;
  const body    = card.querySelector('.intel-card-body');
  const chevron = card.querySelector('.intel-card-chevron');
  if (!body) return;

  const isOpen = card.classList.contains('open');

  if (isOpen) {
    body.style.maxHeight = body.scrollHeight + 'px';
    requestAnimationFrame(() => {
      body.style.transition = 'max-height 0.38s cubic-bezier(0.16,1,0.3,1), opacity 0.25s ease, padding 0.3s ease';
      body.style.maxHeight  = '0';
      body.style.opacity    = '0';
      body.style.padding    = '0 16px';
    });
    card.classList.remove('open');
    if (chevron) chevron.style.transform = 'rotate(0deg)';

  } else {
    // ← CRÍTICO: renderiza os dados ANTES de medir a altura
    renderizarIntelCard(id);

    body.style.display    = '';
    body.style.maxHeight  = '0';
    body.style.opacity    = '0';
    body.style.padding    = '0 16px';
    body.style.overflow   = 'hidden';
    body.style.transition = 'none';
    card.classList.add('open');
    if (chevron) chevron.style.transform = 'rotate(180deg)';

    requestAnimationFrame(() => {
      const h = body.scrollHeight;
      requestAnimationFrame(() => {
        body.style.transition = 'max-height 0.42s cubic-bezier(0.16,1,0.3,1), opacity 0.32s ease 0.06s, padding 0.3s ease';
        body.style.maxHeight  = (h + 32) + 'px';
        body.style.opacity    = '1';
        body.style.padding    = '0 16px 16px';
      });
    });
  }
}

function renderizarIntelCard(id) {
  const dados   = filtrarDadosConsumo();
  const metrica = document.getElementById('filtro-consumo-metrica')?.value || 'quantidade';
  if (id === 'intel-card-nucleo')    renderizarNucleo(dados, metrica);
  if (id === 'intel-card-portfolio') renderizarPortfolio(dados, metrica);
  if (id === 'intel-card-gestao')    renderizarGestao(dados, metrica);
}

function reRenderizarIntelAbertos() {
  ['intel-card-nucleo', 'intel-card-portfolio', 'intel-card-gestao'].forEach(id => {
    const card = document.getElementById(id);
    if (card && card.classList.contains('open')) renderizarIntelCard(id);
  });
}

// ============================================================
// HOOK renderizarConsumo — UMA SÓ VEZ, no final do arquivo
// (scorecard + re-render intel abertos)
// ============================================================

function obterMetricaConsumoAtual() {
    const valor =
        document.getElementById(
            'filtro-consumo-metrica'
        )?.value || 'quantidade';

    const metricasPermitidas =
        new Set([
            'quantidade',
            'kg',
            'frequencia'
        ]);

    return metricasPermitidas.has(valor)
        ? valor
        : 'quantidade';
}

function obterConfigMetricaConsumo(
    metrica = obterMetricaConsumoAtual()
) {
    if (metrica === 'kg') {
        return {
            chave: 'kg',
            label: 'Consumo em kg',
            labelIntensidade: 'consumo total em kg',
            labelTooltip: 'CONSUMO EM KG',
            unidadeSingular: 'kg',
            unidadePlural: 'kg',
            unidadeCurta: 'kg',
            casasDecimais: 2
        };
    }

    if (metrica === 'frequencia') {
        return {
            chave: 'freq',
            label: 'Frequência',
            labelIntensidade: 'nº de pedidos',
            labelTooltip: 'PEDIDOS',
            unidadeSingular: 'pedido',
            unidadePlural: 'pedidos',
            unidadeCurta: 'ped.',
            casasDecimais: 0
        };
    }

    return {
        chave: 'qtd',
        label: 'Quantidade',
        labelIntensidade: 'quantidade total',
        labelTooltip: 'QUANTIDADE',
        unidadeSingular: 'unidade',
        unidadePlural: 'unidades',
        unidadeCurta: 'un.',
        casasDecimais: 0
    };
}

function obterValorAgregadoConsumo(
    agregado,
    metrica = obterMetricaConsumoAtual()
) {
    if (!agregado) {
        return 0;
    }

    const config =
        obterConfigMetricaConsumo(
            metrica
        );

    return Number(
        agregado[config.chave] || 0
    );
}

function formatarValorConsumo(
    valor,
    metrica = obterMetricaConsumoAtual()
) {
    const config =
        obterConfigMetricaConsumo(
            metrica
        );

    return Number(valor || 0)
        .toLocaleString(
            'pt-BR',
            {
                minimumFractionDigits: 0,
                maximumFractionDigits:
                    config.casasDecimais
            }
        );
}

function obterUnidadeConsumo(
    metrica,
    valor = null,
    curta = false
) {
    const config =
        obterConfigMetricaConsumo(
            metrica
        );

    if (curta) {
        return config.unidadeCurta;
    }

    if (
        metrica !== 'kg' &&
        Number(valor) === 1
    ) {
        return config.unidadeSingular;
    }

    return config.unidadePlural;
}

(function hookRenderizarConsumo() {
  if (typeof renderizarConsumo !== 'function') return;
  const _orig = renderizarConsumo;
  renderizarConsumo = function () {
    _orig.apply(this, arguments);
    requestAnimationFrame(() => {
      atualizarScorecard();
      reRenderizarIntelAbertos();

      const dados = filtrarDadosConsumo();
      const metrica = document.getElementById('filtro-consumo-metrica')?.value || 'quantidade';

      renderizarPortfolio(dados, metrica);
      renderizarNucleo(dados, metrica);
      renderizarGestao(dados, metrica);
    });
  };
})();

(function hookFiltrosConsumo() {
  function reRenderizarTodosIntel() {
    const dados   = filtrarDadosConsumo();
    const metrica = document.getElementById('filtro-consumo-metrica')?.value || 'quantidade';
    renderizarPortfolio(dados, metrica);
    renderizarNucleo(dados, metrica);
    renderizarGestao(dados, metrica);
    // Mantém o re-render visual dos abertos (recalcula altura do accordion)
    reRenderizarIntelAbertos();
  }

  ['filtro-consumo-fabrica', 'filtro-consumo-ano', 'filtro-consumo-mes',
   'filtro-consumo-top', 'filtro-consumo-metrica'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.addEventListener('change', reRenderizarTodosIntel);
  });
})();

// ============================================================
// BLOCO 1 — NÚCLEO ESTRATÉGICO
// ============================================================
function renderizarNucleo(dados, metrica) {
  renderizarPadronizacao(dados, metrica);
  renderizarTendencia(dados, metrica);
  renderizarInatividade(dados, metrica);
}

function renderizarPadronizacao(dados, metrica) {
  const el = document.getElementById('intel-padronizacao-content');
  if (!el) return;
  if (!dados.length) { el.innerHTML = '<div class="intel-empty">Sem dados no período</div>'; return; }

  const codFabs = {};
  dados.forEach(r => {
    if (!r.codigo_chapa || !r.fabrica) return;
    if (!codFabs[r.codigo_chapa]) codFabs[r.codigo_chapa] = new Set();
    codFabs[r.codigo_chapa].add(r.fabrica.trim().toUpperCase());
  });

  const agg  = agregarPorCodMes(dados);
  const meses = mesesDados(dados);
  const totais = Object.entries(codFabs).map(([cod, fabs]) => ({
    cod, fabs: [...fabs], nFabs: fabs.size,
    total: totalCod(agg[cod] || {}, meses, metrica)
  })).sort((a, b) => b.nFabs - a.nFabs || b.total - a.total).slice(0, 30);

  const multi  = totais.filter(t => t.nFabs >= 2).length;
  const unicas = totais.filter(t => t.nFabs === 1).length;

  el.innerHTML = `
    <div style="display:flex;gap:8px;margin-bottom:10px;flex-wrap:wrap;">
      <div style="flex:1;min-width:100px;padding:8px 10px;background:rgba(37,99,235,0.06);border:1px solid rgba(37,99,235,0.14);border-radius:8px;text-align:center;">
        <div style="font-size:1.2rem;font-weight:800;color:#1d4ed8;">${multi}</div>
        <div style="font-size:0.68rem;color:#64748b;margin-top:2px;">Multi-fábrica</div>
      </div>
      <div style="flex:1;min-width:100px;padding:8px 10px;background:rgba(239,68,68,0.06);border:1px solid rgba(239,68,68,0.14);border-radius:8px;text-align:center;">
        <div style="font-size:1.2rem;font-weight:800;color:#dc2626;">${unicas}</div>
        <div style="font-size:0.68rem;color:#64748b;margin-top:2px;">Exclusiva (1 fábrica)</div>
      </div>
    </div>
    <div class="intel-scroll">
      ${totais.map(t => `
        <div class="intel-row">
          <span class="intel-row-code">${t.cod}</span>
          <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;justify-content:flex-end;">
            <span class="intel-badge ${t.nFabs >= 2 ? 'intel-badge-multi' : 'intel-badge-unica'}">
              ${t.nFabs === 1 ? '⚠️ ' : ''}${t.nFabs} fábrica${t.nFabs !== 1 ? 's' : ''}
            </span>
            <span class="intel-row-meta">${t.total.toLocaleString('pt-BR')} ${metrica === 'quantidade' ? 'unidades' : 'pedidos'}</span>
          </div>
        </div>`).join('')}
    </div>`;
}

function renderizarTendencia(dados, metrica) {
  const el = document.getElementById('intel-tendencia-content');
  if (!el) return;
  if (!dados.length) { el.innerHTML = '<div class="intel-empty">Sem dados no período</div>'; return; }

  const meses = mesesDados(dados);
  if (meses.length < 4) { el.innerHTML = '<div class="intel-empty">Necessário ao menos 4 meses de dados para calcular tendência</div>'; return; }

  const mesesRecentes   = _sliceRecentes(meses);
  const mesesAnteriores = _sliceAnteriores(meses);
  const agg = agregarPorCodMes(dados);

  const resultados = Object.entries(agg).map(([cod, codMap]) => {
    const recente    = totalCod(codMap, mesesRecentes, metrica);
    const anterior   = totalCod(codMap, mesesAnteriores, metrica);
    const totalGeral = recente + anterior;
    let trend = '→', cor = '#64748b', bg = 'rgba(148,163,184,0.08)', rowBg = 'transparent', rowBorder = 'transparent';
    if (anterior > 0 && recente === 0) {
      trend = '↓'; cor = '#dc2626'; bg = 'rgba(220,38,38,.08)';
      rowBg = 'rgba(220,38,38,0.04)'; rowBorder = '#fca5a5';
    } else if (recente > anterior * 1.2) {
      trend = '↑'; cor = '#16a34a'; bg = 'rgba(34,197,94,.08)';
      rowBg = 'rgba(34,197,94,0.05)'; rowBorder = '#86efac';
    } else if (recente < anterior * 0.8) {
      trend = '↓'; cor = '#dc2626'; bg = 'rgba(220,38,38,.08)';
      rowBg = 'rgba(220,38,38,0.04)'; rowBorder = '#fca5a5';
    } else {
      rowBg = 'rgba(148,163,184,0.04)'; rowBorder = '#e2e8f0';
    }
    return { cod, recente, anterior, totalGeral, trend, cor, bg, rowBg, rowBorder };
  }).filter(t => t.totalGeral > 0).sort((a, b) => b.totalGeral - a.totalGeral).slice(0, 40);

  const crescendo = resultados.filter(r => r.trend === '↑').length;
  const estavel   = resultados.filter(r => r.trend === '→').length;
  const queda     = resultados.filter(r => r.trend === '↓').length;

  el.innerHTML = `
    <div style="display:flex;gap:8px;margin-bottom:10px;flex-wrap:wrap">
      <div style="flex:1;min-width:80px;padding:6px 8px;background:rgba(34,197,94,0.06);border:1px solid rgba(34,197,94,0.14);border-radius:8px;text-align:center">
        <div style="font-size:1.1rem;font-weight:800;color:#16a34a">↑ ${crescendo}</div>
        <div style="font-size:0.68rem;color:#64748b;margin-top:1px">Crescendo</div>
      </div>
      <div style="flex:1;min-width:80px;padding:6px 8px;background:rgba(148,163,184,0.08);border:1px solid rgba(148,163,184,0.2);border-radius:8px;text-align:center">
        <div style="font-size:1.1rem;font-weight:800;color:#64748b">→ ${estavel}</div>
        <div style="font-size:0.68rem;color:#64748b;margin-top:1px">Estável</div>
      </div>
      <div style="flex:1;min-width:80px;padding:6px 8px;background:rgba(239,68,68,0.06);border:1px solid rgba(239,68,68,0.14);border-radius:8px;text-align:center">
        <div style="font-size:1.1rem;font-weight:800;color:#dc2626">↓ ${queda}</div>
        <div style="font-size:0.68rem;color:#64748b;margin-top:1px">Em queda</div>
      </div>
    </div>
    <div class="intel-scroll">
      ${resultados.map(t => `
        <div class="intel-row" style="background:${t.rowBg};border-left:3px solid ${t.rowBorder};padding-left:7px">
          <span class="intel-row-cod">${t.cod}</span>
          <div style="display:flex;align-items:center;gap:6px;flex:1;justify-content:flex-end">
            <span style="font-size:0.72rem;color:#94a3b8">${Number(t.anterior).toLocaleString('pt-BR')} → ${Number(t.recente).toLocaleString('pt-BR')}</span>
            <span style="font-size:0.78rem;font-weight:700;color:${t.cor};background:${t.bg};padding:2px 7px;border-radius:99px">${t.trend}</span>
          </div>
        </div>`).join('')}
    </div>`;
}

function renderizarInatividade(dados, metrica) {
  const el = document.getElementById('intel-inatividade-content');
  if (!el) return;
  if (!dados.length) { el.innerHTML = '<div class="intel-empty">Sem dados no período</div>'; return; }

  const meses      = mesesDados(dados);
  const totalMeses = meses.length;
  if (!totalMeses) { el.innerHTML = '<div class="intel-empty">Sem dados</div>'; return; }

  const agg = agregarPorCodMes(dados);
  const resultados = Object.entries(agg).map(([cod, codMap]) => {
    const mesesAtivos   = meses.filter(m => codMap[m] && (metrica === 'quantidade' ? codMap[m].qtd : codMap[m].freq) > 0).length;
    const mesesInativos = totalMeses - mesesAtivos;
    const percInativo   = Number(((mesesInativos / totalMeses) * 100).toFixed(0));
    return { cod, mesesInativos, totalMeses, percInativo };
  }).filter(t => t.mesesInativos > 0)
    .sort((a, b) => b.mesesInativos - a.mesesInativos || b.percInativo - a.percInativo)
    .slice(0, 40);

  if (!resultados.length) {
    el.innerHTML = '<div class="intel-empty">Todas as chapas tiveram consumo em todos os meses do período</div>';
    return;
  }

  const altaInativ  = resultados.filter(t => t.percInativo >= 75).length;
  const mediaInativ = resultados.filter(t => t.percInativo >= 50 && t.percInativo < 75).length;
  const baixaInativ = resultados.filter(t => t.percInativo < 50).length;

  el.innerHTML = `
    <div style="display:flex;gap:8px;margin-bottom:10px;flex-wrap:wrap">
      <div style="flex:1;min-width:80px;padding:6px 8px;background:rgba(239,68,68,0.06);border:1px solid rgba(239,68,68,0.14);border-radius:8px;text-align:center">
        <div style="font-size:1.1rem;font-weight:800;color:#dc2626">✕ ${altaInativ}</div>
        <div style="font-size:0.68rem;color:#64748b;margin-top:1px">Alta ≥75%</div>
      </div>
      <div style="flex:1;min-width:80px;padding:6px 8px;background:rgba(245,158,11,0.06);border:1px solid rgba(245,158,11,0.2);border-radius:8px;text-align:center">
        <div style="font-size:1.1rem;font-weight:800;color:#d97706">⚠ ${mediaInativ}</div>
        <div style="font-size:0.68rem;color:#64748b;margin-top:1px">Média 50–74%</div>
      </div>
      <div style="flex:1;min-width:80px;padding:6px 8px;background:rgba(148,163,184,0.08);border:1px solid rgba(148,163,184,0.2);border-radius:8px;text-align:center">
        <div style="font-size:1.1rem;font-weight:800;color:#64748b">~ ${baixaInativ}</div>
        <div style="font-size:0.68rem;color:#64748b;margin-top:1px">Baixa &lt;50%</div>
      </div>
    </div>
    <div class="intel-scroll">
      ${resultados.map(t => {
        const isAlta   = t.percInativo >= 75;
        const isMedia  = t.percInativo >= 50 && t.percInativo < 75;
        const cor      = isAlta ? '#dc2626' : isMedia ? '#d97706' : '#64748b';
        const rowBg    = isAlta ? 'rgba(220,38,38,0.04)'  : isMedia ? 'rgba(245,158,11,0.04)'  : 'rgba(148,163,184,0.04)';
        const rowBorder= isAlta ? '#fca5a5'                : isMedia ? '#fde68a'                 : '#e2e8f0';
        return `<div class="intel-row" style="background:${rowBg};border-left:3px solid ${rowBorder};padding-left:7px">
          <span class="intel-row-code">${t.cod}</span>
          <div style="display:flex;align-items:center;gap:6px">
            <div style="width:50px;height:6px;background:#f1f5f9;border-radius:99px;overflow:hidden">
              <div style="width:${t.percInativo}%;height:100%;background:${cor};border-radius:99px"></div>
            </div>
            <span class="intel-row-meta" style="color:${cor};font-weight:700">${t.mesesInativos} de ${t.totalMeses}</span>
          </div>
        </div>`;
      }).join('')}
    </div>`;
}

// ============================================================
// BLOCO 2 — INTELIGÊNCIA DE PORTFÓLIO
// ============================================================
function renderizarPortfolio(dados, metrica) {
  renderizarPareto(dados, metrica);
  renderizarUltimaData(dados);
}

function renderizarPareto(dados, metrica) {
  const el = document.getElementById('intel-pareto-content');
  if (!el) return;
  if (!dados.length) { el.innerHTML = '<div class="intel-empty">Sem dados no período</div>'; return; }

  const agg    = agregarPorCodMes(dados);
  const meses  = mesesDados(dados);
  const totais = Object.entries(agg).map(([cod, codMap]) => ({
    cod, total: totalCod(codMap, meses, metrica)
  })).filter(t => t.total > 0).sort((a, b) => b.total - a.total);

  const totalGeral = totais.reduce((s, t) => s + t.total, 0);
  if (!totalGeral) { el.innerHTML = '<div class="intel-empty">Sem dados</div>'; return; }

  let acum = 0, nucleoCount = 0;
  const com80 = totais.map(t => {
    acum += t.total;
    const percAcum = (acum / totalGeral * 100).toFixed(1);
    const noNucleo = (acum - t.total) < totalGeral * 0.8;
    if (noNucleo) nucleoCount++;
    return { ...t, percAcum, noNucleo };
  });

  const percNucleo = (nucleoCount / totais.length * 100).toFixed(1);

  el.innerHTML = `
    <div style="padding:10px;background:linear-gradient(135deg,rgba(34,197,94,0.06),rgba(34,197,94,0.12));border:1px solid rgba(34,197,94,0.2);border-radius:10px;margin-bottom:10px;text-align:center;">
      <div style="font-size:0.72rem;color:#64748b;margin-bottom:4px;">Núcleo 80% do consumo</div>
      <div style="font-size:1.5rem;font-weight:800;color:#16a34a;">${nucleoCount} chapas</div>
      <div style="font-size:0.72rem;color:#64748b;">${percNucleo}% do total de códigos ativos</div>
    </div>
    <div class="intel-scroll">
      ${com80.slice(0, 40).map(t => `
        <div class="intel-row">
          <div style="display:flex;align-items:center;gap:6px;flex:1;min-width:0;">
            <span class="intel-row-code">${t.cod}</span>
            <span class="intel-badge ${t.noNucleo ? 'intel-badge-nucleo' : 'intel-badge-revisao'}">
              ${t.noNucleo ? '🔑 Núcleo' : '⚠️ Revisão'}
            </span>
          </div>
          <div class="intel-row-meta">
            ${t.total.toLocaleString('pt-BR')}
            <span style="color:#cbd5e1;margin-left:4px;">${t.percAcum}% acumulado</span>
          </div>
        </div>`).join('')}
    </div>`;
}

function renderizarComparativoUnidades(
    codigo
) {
    const el =
        document.getElementById(
            'intel-comparativo-content'
        );

    if (!el) {
        return;
    }

    const cod =
        String(codigo || '')
            .trim()
            .toUpperCase();

    if (!cod) {
        el.innerHTML =
            '<div class="intel-empty">Digite um código acima para ver o comparativo</div>';

        return;
    }

    const dados =
        filtrarDadosConsumo();

    const metrica =
        obterMetricaConsumoAtual();

    const configMetrica =
        obterConfigMetricaConsumo(
            metrica
        );

    const porFabrica = {};

    dados.forEach(r => {
        const codigoRegistro =
            String(
                r.codigo_chapa || ''
            )
                .trim()
                .toUpperCase();

        if (
            codigoRegistro !== cod
        ) {
            return;
        }

        const fabrica =
            String(
                r.fabrica ||
                'Sem fábrica'
            ).trim();

        if (!porFabrica[fabrica]) {
            porFabrica[fabrica] = {
                qtd: 0,
                kg: 0,
                freq: 0
            };
        }

        porFabrica[fabrica].qtd +=
            Number(
                r.quantidade || 0
            );

        porFabrica[fabrica].kg +=
            Number(
                r.quantidade_kg || 0
            );

        porFabrica[fabrica].freq +=
            1;
    });

    const fabList =
        Object.entries(
            porFabrica
        )
            .map(
                ([fab, valores]) => ({
                    fab,
                    total:
                        obterValorAgregadoConsumo(
                            valores,
                            metrica
                        )
                })
            )
            .filter(
                item =>
                    item.total > 0
            )
            .sort(
                (a, b) =>
                    b.total -
                    a.total
            );

    if (!fabList.length) {
        el.innerHTML = `
            <div class="intel-empty">
                Código
                "<strong>${cod}</strong>"
                não encontrado no período filtrado
            </div>
        `;

        return;
    }

    const maxVal =
        fabList[0].total || 1;

    el.innerHTML = `
        <div
            style="
                font-size:0.75rem;
                font-weight:700;
                color:#334155;
                margin-bottom:8px;
            "
        >
            ${cod} —
            ${fabList.length}
            unidade${
                fabList.length !== 1
                    ? 's'
                    : ''
            } com consumo
        </div>

        ${
            fabList.map(f => `
                <div class="intel-comp-row">
                    <div
                        class="intel-comp-fab"
                        title="${f.fab}"
                    >
                        ${
                            f.fab
                                .replace(
                                    'VOTUPORANGA',
                                    'VTG'
                                )
                                .replace(
                                    'MIRASSOL',
                                    'MRL'
                                )
                                .replace(
                                    'RIO PRETO',
                                    'RTP'
                                )
                                .replace(
                                    'APARECIDA DO TABOADO',
                                    'APC'
                                )
                        }
                    </div>

                    <div
                        class="intel-comp-bar-wrap"
                    >
                        <div
                            class="intel-comp-bar"
                            style="
                                width:${
                                    (
                                        f.total /
                                        maxVal *
                                        100
                                    ).toFixed(1)
                                }%;
                                opacity:${
                                    (
                                        0.4 +
                                        f.total /
                                        maxVal *
                                        0.6
                                    ).toFixed(2)
                                };
                            "
                        ></div>
                    </div>

                    <div
                        class="intel-comp-val"
                    >
                        ${
                            formatarValorConsumo(
                                f.total,
                                metrica
                            )
                        }
                    </div>

                    <span
                        style="
                            font-size:0.66rem;
                            color:#94a3b8;
                            white-space:nowrap;
                        "
                    >
                        ${configMetrica.unidadeCurta}
                    </span>
                </div>
            `).join('')
        }
    `;
}

function renderizarUltimaData(dados) {
  const el = document.getElementById('intel-ultimadata-content');
  if (!el) return;
  if (!dados.length) { el.innerHTML = '<div class="intel-empty">Sem dados no período</div>'; return; }

  const ultimaData = {};
  dados.forEach(r => {
    if (!r.data_sol || !r.codigo_chapa) return;
    if (!ultimaData[r.codigo_chapa] || r.data_sol > ultimaData[r.codigo_chapa]) {
        ultimaData[r.codigo_chapa] = r.data_sol;
    }
  });

  const hoje = new Date();
  const resultados = Object.entries(ultimaData).map(([cod, data]) => {
    const meses = Math.floor((hoje - new Date(data)) / (1000 * 60 * 60 * 24 * 30.5));
    let classeAlerta = 'intel-alert-date-ok', labelAlerta = 'Recente';
    if (meses >= 6 && meses < 12) { classeAlerta = 'intel-alert-date-warn';   labelAlerta = 'Atenção'; }
    if (meses >= 12)              { classeAlerta = 'intel-alert-date-danger'; labelAlerta = 'Inativo +1 ano'; }
    return { cod, data, meses, classeAlerta, labelAlerta };
  }).sort((a, b) => b.meses - a.meses).slice(0, 40);

  const recentes = resultados.filter(t => t.classeAlerta === 'intel-alert-date-ok').length;
  const atencao  = resultados.filter(t => t.classeAlerta === 'intel-alert-date-warn').length;
  const inativos = resultados.filter(t => t.classeAlerta === 'intel-alert-date-danger').length;

  el.innerHTML = `
    <div style="display:flex;gap:6px;margin-bottom:10px;flex-wrap:wrap">
      <div style="flex:1;min-width:70px;padding:6px 8px;background:rgba(34,197,94,0.06);border:1px solid rgba(34,197,94,0.14);border-radius:8px;text-align:center">
        <div style="font-size:1.1rem;font-weight:800;color:#16a34a">${recentes}</div>
        <div style="font-size:0.65rem;color:#64748b;margin-top:1px">Recente</div>
      </div>
      <div style="flex:1;min-width:70px;padding:6px 8px;background:rgba(245,158,11,0.06);border:1px solid rgba(245,158,11,0.2);border-radius:8px;text-align:center">
        <div style="font-size:1.1rem;font-weight:800;color:#d97706">${atencao}</div>
        <div style="font-size:0.65rem;color:#64748b;margin-top:1px">Atenção</div>
      </div>
      <div style="flex:1;min-width:70px;padding:6px 8px;background:rgba(239,68,68,0.06);border:1px solid rgba(239,68,68,0.14);border-radius:8px;text-align:center">
        <div style="font-size:1.1rem;font-weight:800;color:#dc2626">${inativos}</div>
        <div style="font-size:0.65rem;color:#64748b;margin-top:1px">Inativo +1 ano</div>
      </div>
    </div>
    <div class="intel-scroll">
      ${resultados.map(t => `
        <div class="intel-row">
          <span class="intel-row-code">${t.cod}</span>
          <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;justify-content:flex-end;">
            <span class="intel-alert-date ${t.classeAlerta}">${t.labelAlerta}</span>
            <span class="intel-row-meta">${_tempoRelativo(t.data)}</span>
          </div>
        </div>`).join('')}
    </div>`;
}

// ============================================================
// BLOCO 3 — GESTÃO & AÇÃO
// ============================================================
function renderizarGestao(dados, metrica) {
  renderizarCandidatasExclusao(dados, metrica);
  renderizarDiversidade(dados, metrica);
  renderizarTendenciaQueda(dados, metrica);
}

function renderizarCandidatasExclusao(dados, metrica) {
  const el        = document.getElementById('intel-candidatas-content');
  const actionsEl = document.getElementById('intel-candidatas-actions');
  const btnExport = document.getElementById('btn-exportar-candidatas');
  if (!el) return;
  if (!dados.length) { el.innerHTML = '<div class="intel-empty">Sem dados no período</div>'; return; }

  const agg        = agregarPorCodMes(dados);
  const meses      = mesesDados(dados);
  const totalMeses = meses.length;

  const totais = Object.entries(agg).map(([cod, codMap]) => ({
    cod, total: totalCod(codMap, meses, metrica)
  })).filter(t => t.total > 0).sort((a, b) => b.total - a.total);

  const mediaGeral      = totais.reduce((s, t) => s + t.total, 0) / (totais.length || 1);
  const mesesRecentes   = _sliceRecentes(meses);
  const mesesAnteriores = _sliceAnteriores(meses);

  const candidatas = totais.filter(t => {
    const codMap          = agg[t.cod] || {};
    const baixoConsumo    = t.total < mediaGeral;
    const mesesAtivos     = meses.filter(m => codMap[m] && (metrica === 'quantidade' ? codMap[m].qtd : codMap[m].freq) > 0).length;
    const muitaInatividade = (totalMeses - mesesAtivos) / (totalMeses || 1) >= 0.5;
    const rec              = totalCod(codMap, mesesRecentes, metrica);
    const ant              = totalCod(codMap, mesesAnteriores, metrica);
    const emQueda          = ant > 0 && rec < ant * 0.8;
    return ((baixoConsumo ? 1 : 0) + (muitaInatividade ? 1 : 0) + (emQueda ? 1 : 0)) >= 2;
  });

  if (!candidatas.length) {
    el.innerHTML = '<div class="intel-empty">Nenhuma chapa identificada como candidata à exclusão no período filtrado</div>';
    if (actionsEl) actionsEl.style.display = 'none';
    if (btnExport) btnExport.style.display = 'none';
    return;
  }

  if (actionsEl) actionsEl.style.display = 'block';
  if (btnExport) btnExport.style.display = 'flex';

  el.innerHTML = `
    <div class="intel-scroll" id="intel-candidatas-lista">
      ${candidatas.slice(0, 60).map(t => {
        const codMap        = agg[t.cod] || {};
        const mesesAtivos   = meses.filter(m => codMap[m] && (metrica === 'quantidade' ? codMap[m].qtd : codMap[m].freq) > 0).length;
        const mesesInativos = totalMeses - mesesAtivos;
        const rec           = totalCod(codMap, mesesRecentes, metrica);
        const ant           = totalCod(codMap, mesesAnteriores, metrica);
        let trendIcon = '→', trendCor = '#94a3b8';
        if (ant > 0 && rec < ant * 0.8)    { trendIcon = '↓'; trendCor = '#dc2626'; }
        else if (ant === 0 && rec === 0)   { trendIcon = '✕'; trendCor = '#dc2626'; }
const unidade =
    obterConfigMetricaConsumo(
        metrica
    ).unidadePlural;
        return `
        <label class="intel-check-row" data-cod="${t.cod}" data-total="${t.total}" data-inativos="${mesesInativos}" data-total-meses="${totalMeses}" style="display:flex;align-items:center;gap:10px;padding:8px 10px;border-bottom:1px solid #f1f5f9;cursor:pointer;width:100%;box-sizing:border-box;">
            <input type="checkbox" class="chk-candidata" onchange="atualizarContadorCandidatas()" style="flex-shrink:0;width:16px;height:16px;cursor:pointer;">
            <span style="font-weight:700;color:#0f172a;font-size:0.8rem;flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${t.cod}</span>
            <span style="color:${trendCor};font-weight:700;font-size:0.95rem;flex-shrink:0;">${trendIcon}</span>
            <span style="font-size:0.72rem;color:#475569;flex-shrink:0;white-space:nowrap;">${t.total.toLocaleString('pt-BR')} ${unidade}</span>
            <span style="font-size:0.68rem;color:#94a3b8;flex-shrink:0;white-space:nowrap;">${mesesInativos}/${totalMeses} meses inativos</span>
        </label>`;
      }).join('')}
    </div>`;

  atualizarContadorCandidatas();
}

function atualizarContadorCandidatas() {
  const sel = document.querySelectorAll('.chk-candidata:checked').length;
  const el  = document.getElementById('intel-candidatas-sel-count');
  if (el) el.textContent = `${sel} selecionada${sel !== 1 ? 's' : ''}`;
}

function selecionarTodasCandidatas(marcar) {
  document.querySelectorAll('.chk-candidata').forEach(c => c.checked = marcar);
  atualizarContadorCandidatas();
}

function exportarCandidatasExclusao() {
  const rows  = document.querySelectorAll('.intel-check-row');
  const linhas = [['Código', 'Total Consumo', 'Meses Inativos', 'Total Meses', 'Selecionado']];
  rows.forEach(row => {
    const chk = row.querySelector('.chk-candidata');
    linhas.push([row.dataset.cod || '', row.dataset.total || '', row.dataset.inativos || '',
                 row.dataset.totalMeses || '', chk && chk.checked ? 'Sim' : 'Não']);
  });
  const csv  = linhas.map(l => l.map(v => `"${v}"`).join(',')).join('\n');
  const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
  const a    = document.createElement('a');
  a.href     = URL.createObjectURL(blob);
  a.download = 'candidatas_exclusao.csv';
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(a.href);
}

function renderizarDiversidade(dados, metrica) {
  const el = document.getElementById('intel-diversidade-content');
  if (!el) return;
  if (!dados.length) { el.innerHTML = '<div class="intel-empty">Sem dados no período</div>'; return; }

  const fabCods = {};
  dados.forEach(r => {
    if (!r.fabrica || !r.codigo_chapa) return;
    const fab = r.fabrica.trim().toUpperCase();
    if (!fabCods[fab]) fabCods[fab] = new Set();
    fabCods[fab].add(r.codigo_chapa);
  });

  const ranking = Object.entries(fabCods)
    .map(([fab, cods]) => ({ fab, nCods: cods.size }))
    .sort((a, b) => b.nCods - a.nCods);

  if (!ranking.length) { el.innerHTML = '<div class="intel-empty">Sem dados</div>'; return; }
  const maxCods  = ranking[0].nCods || 1;
  const mediaDiv = ranking.reduce((s, r) => s + r.nCods, 0) / ranking.length;

  el.innerHTML = `
    <div style="font-size:0.72rem;color:#64748b;margin-bottom:8px;">
      Média: <strong>${mediaDiv.toFixed(1)}</strong> códigos por unidade
    </div>
    <div class="intel-scroll">
      ${ranking.map((r, i) => {
        const altoDiv = r.nCods > mediaDiv * 1.3;
        return `<div style="margin-bottom:8px;">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:4px;">
            <span style="font-size:0.76rem;font-weight:600;color:#334155;">${i + 1}. ${r.fab}</span>
            <div style="display:flex;align-items:center;gap:6px;">
              ${altoDiv ? `<span class="intel-badge intel-badge-revisao" style="font-size:0.62rem;">Alta diversidade</span>` : ''}
              <span style="font-size:0.78rem;font-weight:800;color:#0f172a;">${r.nCods}</span>
              <span style="font-size:0.66rem;color:#94a3b8;">códigos</span>
            </div>
          </div>
          <div class="intel-div-bar-wrap">
            <div class="intel-div-bar" style="width:${(r.nCods / maxCods * 100).toFixed(1)}%;opacity:${(0.3 + r.nCods / maxCods * 0.7).toFixed(2)};"></div>
          </div>
        </div>`;
      }).join('')}
    </div>`;
}

function renderizarTendenciaQueda(dados, metrica) {
  const el = document.getElementById('intel-tendencia-queda-content');
  if (!el) return;
  if (!dados.length) { el.innerHTML = '<div class="intel-empty">Sem dados no período</div>'; return; }

  const agg   = agregarPorCodMes(dados);
  const meses = mesesDados(dados);
  if (meses.length < 2) { el.innerHTML = '<div class="intel-empty">Necessário ao menos 2 meses</div>'; return; }

  const recentes   = _sliceRecentes(meses);
  const anteriores = _sliceAnteriores(meses);

  const quedas = Object.entries(agg).map(([cod, codMap]) => {
    const rec = totalCod(codMap, recentes, metrica);
    const ant = totalCod(codMap, anteriores, metrica);
    if (ant <= 0) return null;
    const variacao = ((rec - ant) / ant * 100).toFixed(0);
    if (rec >= ant * 0.85) return null;
    return { cod, rec, ant, variacao };
  }).filter(Boolean).sort((a, b) => a.variacao - b.variacao).slice(0, 20);

  if (!quedas.length) {
    el.innerHTML = '<div class="intel-empty" style="color:#16a34a"><i class="fas fa-check-circle"></i> Nenhuma chapa em queda no período</div>';
    return;
  }

  const zeradas = quedas.filter(t => t.variacao === '-100').length;
  const forte   = quedas.filter(t => parseFloat(t.variacao) <= -50 && t.variacao !== '-100').length;
  const leve    = quedas.length - zeradas - forte;

  el.innerHTML = `
    <div style="display:flex;gap:8px;margin-bottom:10px;flex-wrap:wrap">
      <div style="flex:1;min-width:80px;padding:6px 8px;background:rgba(245,158,11,0.06);border:1px solid rgba(245,158,11,0.2);border-radius:8px;text-align:center">
        <div style="font-size:1.1rem;font-weight:800;color:#d97706">↘ ${leve}</div>
        <div style="font-size:0.68rem;color:#64748b;margin-top:1px">Queda leve</div>
      </div>
      <div style="flex:1;min-width:80px;padding:6px 8px;background:rgba(239,68,68,0.06);border:1px solid rgba(239,68,68,0.14);border-radius:8px;text-align:center">
        <div style="font-size:1.1rem;font-weight:800;color:#dc2626">↓ ${forte}</div>
        <div style="font-size:0.68rem;color:#64748b;margin-top:1px">Queda forte</div>
      </div>
      <div style="flex:1;min-width:80px;padding:6px 8px;background:rgba(127,29,29,0.06);border:1px solid rgba(127,29,29,0.2);border-radius:8px;text-align:center">
        <div style="font-size:1.1rem;font-weight:800;color:#991b1b">✕ ${zeradas}</div>
        <div style="font-size:0.68rem;color:#64748b;margin-top:1px">Zeradas</div>
      </div>
    </div>
    <div class="intel-scroll">
      ${quedas.map(t => {
        const v = parseFloat(t.variacao);
        const isZerada = t.variacao === '-100';
        const isForte  = v <= -50 && !isZerada;
        const rowBg     = isZerada ? 'rgba(127,29,29,0.06)'  : isForte ? 'rgba(220,38,38,0.04)'  : 'rgba(245,158,11,0.04)';
        const rowBorder = isZerada ? '#fca5a5'                : isForte ? '#fca5a5'                : '#fde68a';
        const badgeCor  = isZerada ? '#991b1b'                : isForte ? '#dc2626'                : '#d97706';
        const badgeBg   = isZerada ? 'rgba(127,29,29,0.1)'   : isForte ? 'rgba(220,38,38,.08)'    : 'rgba(245,158,11,0.08)';
        return `<div class="intel-row" style="background:${rowBg};border-left:3px solid ${rowBorder};padding-left:7px">
          <span class="intel-row-cod">${t.cod}</span>
          <div style="display:flex;align-items:center;gap:6px;flex:1;justify-content:flex-end">
            <span style="font-size:0.72rem;color:#94a3b8">${Number(t.ant).toLocaleString('pt-BR')} → ${Number(t.rec).toLocaleString('pt-BR')}</span>
            <span style="font-size:0.78rem;font-weight:700;color:${badgeCor};background:${badgeBg};padding:2px 7px;border-radius:99px">${t.variacao}%</span>
          </div>
        </div>`;
      }).join('')}
    </div>`;
}

// ============================================================
// SCORECARD ESTRATÉGICO
// ============================================================
let _scorecardTimer = null;

function atualizarScorecard() {
  // Debounce: evita rodar múltiplas vezes no mesmo ciclo
  clearTimeout(_scorecardTimer);
  _scorecardTimer = setTimeout(_executarScorecard, 60);
}

function _executarScorecard() {
  const dados   = filtrarDadosConsumo();
  const metrica = document.getElementById('filtro-consumo-metrica')?.value || 'quantidade';
  const agg     = agregarPorCodMes(dados);
  const meses   = mesesDados(dados);

  const totais = Object.entries(agg)
    .map(([cod, codMap]) => ({ cod, total: totalCod(codMap, meses, metrica), codMap }))
    .filter(t => t.total > 0)
    .sort((a, b) => b.total - a.total);

  const totalGeral = totais.reduce((s, t) => s + t.total, 0);

  // ── KPI 1: Núcleo 80% ──
  let acum = 0, nucleoCount = 0;
  for (const t of totais) {
    acum += t.total;
    nucleoCount++;
    if (acum >= totalGeral * 0.8) break;
  }
  const percNucleo = totais.length ? (nucleoCount / totais.length * 100).toFixed(0) : 0;

  const elNV = document.getElementById('sc-nucleo-val');
  const elNB = document.getElementById('sc-nucleo-badge');
  const elNR = document.getElementById('sc-nucleo-bar');
  const elNF = document.getElementById('sc-nucleo-footer');
  const elNS = document.getElementById('sc-nucleo-sub');

  if (elNV) {
    elNV.textContent = nucleoCount.toLocaleString('pt-BR');
    if (elNS) elNS.textContent = `chapas = 80% do consumo (${percNucleo}% do mix)`;
    if (elNB) {
      const badge = percNucleo <= 20 ? { txt: 'Concentrado', bg: '#dcfce7', cor: '#15803d' }
                  : percNucleo <= 35 ? { txt: 'Moderado',    bg: '#fef9c3', cor: '#92400e' }
                  :                    { txt: 'Pulverizado',  bg: '#fee2e2', cor: '#dc2626' };
      elNB.textContent       = badge.txt;
      elNB.style.background  = badge.bg;
      elNB.style.color       = badge.cor;
    }
    setTimeout(() => { if (elNR) elNR.style.width = Math.min(percNucleo * 2, 100) + '%'; }, 120);
    const statusN = percNucleo <= 20
      ? { cls: 'sc-status-ok',     icon: '✓', txt: 'Portfólio concentrado — saudável' }
      : percNucleo <= 35
      ? { cls: 'sc-status-warn',   icon: '⚠', txt: 'Mix moderado — monitorar' }
      : { cls: 'sc-status-danger', icon: '●', txt: 'Portfólio pulverizado — revisar' };
    if (elNF) { elNF.className = 'sc-kpi-footer ' + statusN.cls; elNF.innerHTML = `${statusN.icon} ${statusN.txt}`; }
  }

  // ── KPI 2: Tendência ──
  const recentes   = _sliceRecentes(meses);
  const anteriores = _sliceAnteriores(meses);

  let emAlta = 0, emQueda = 0;
  totais.forEach(({ codMap }) => {
    const rec = totalCod(codMap, recentes, metrica);
    const ant = totalCod(codMap, anteriores, metrica);
    if      (ant > 0 && rec > ant * 1.15) emAlta++;
    else if (ant > 0 && rec < ant * 0.85) emQueda++;
    else if (ant === 0 && rec > 0)        emAlta++;
  });
  const totalAnalisados = totais.length || 1;
  const barTend = (emAlta / totalAnalisados * 100);

  const elTV = document.getElementById('sc-tend-val');
  const elTB = document.getElementById('sc-tend-badge');
  const elTR = document.getElementById('sc-tend-bar');
  const elTF = document.getElementById('sc-tend-footer');
  const elTS = document.getElementById('sc-tend-sub');

  if (elTV) {
    elTV.textContent = emAlta.toLocaleString('pt-BR');
    if (elTS) elTS.textContent = `em alta ▲  ·  ${emQueda} em queda ▼  ·  ${totalAnalisados - emAlta - emQueda} estáveis`;
    if (elTB) {
      elTB.textContent      = (emAlta / totalAnalisados * 100).toFixed(0) + '% em alta';
      elTB.style.background = '#dbeafe';
      elTB.style.color      = '#1d4ed8';
    }
    setTimeout(() => { if (elTR) elTR.style.width = barTend + '%'; }, 120);
    const statusT = emQueda === 0
      ? { cls: 'sc-status-ok',     icon: '▲', txt: 'Nenhuma chapa em queda' }
      : emQueda <= totalAnalisados * 0.2
      ? { cls: 'sc-status-warn',   icon: '⚠', txt: `${emQueda} chapas precisam de atenção` }
      : { cls: 'sc-status-danger', icon: '▼', txt: `${emQueda} chapas em queda crítica` };
    if (elTF) { elTF.className = 'sc-kpi-footer ' + statusT.cls; elTF.innerHTML = `${statusT.icon} ${statusT.txt}`; }
  }

  // ── KPI 3: Candidatas ──
  const mediaGeral = totais.length ? totais.reduce((s, t) => s + t.total, 0) / totais.length : 0;

  const candidatas = totais.filter(({ total, codMap }) => {
const mesesAtivos = meses.filter(
    mes =>
        obterValorAgregadoConsumo(
            codMap[mes],
            metrica
        ) > 0
).length;
    const muitaInatividade = (meses.length - mesesAtivos) / (meses.length || 1) > 0.5;
    const rec = totalCod(codMap, recentes, metrica);
    const ant = totalCod(codMap, anteriores, metrica);
    const emQ = ant > 0 && rec < ant * 0.8;
    return [total < mediaGeral, muitaInatividade, emQ].filter(Boolean).length >= 2;
  });

  const nCand = candidatas.length;
  const barC  = Math.min(nCand / (totais.length || 1) * 300, 100);

  const elGV = document.getElementById('sc-gestao-val');
  const elGB = document.getElementById('sc-gestao-badge');
  const elGR = document.getElementById('sc-gestao-bar');
  const elGF = document.getElementById('sc-gestao-footer');

  if (elGV) {
    elGV.textContent = nCand.toLocaleString('pt-BR');
    const gestaoCard = document.getElementById('sc-gestao');
    if (gestaoCard) gestaoCard.classList.toggle('sc-kpi-urgente', nCand > 5);
    if (elGB) {
      const percC          = totais.length ? (nCand / totais.length * 100).toFixed(0) : 0;
      elGB.textContent     = percC + '% do mix';
      elGB.style.background = nCand === 0 ? '#dcfce7' : nCand <= 5 ? '#fef9c3' : '#fee2e2';
      elGB.style.color      = nCand === 0 ? '#15803d' : nCand <= 5 ? '#92400e' : '#dc2626';
    }
    setTimeout(() => { if (elGR) elGR.style.width = barC + '%'; }, 120);
    const statusG = nCand === 0
      ? { cls: 'sc-status-ok',     icon: '✓', txt: 'Cadastro limpo — nenhuma ação' }
      : nCand <= 5
      ? { cls: 'sc-status-warn',   icon: '⚠', txt: 'Revisão recomendada' }
      : { cls: 'sc-status-danger', icon: '●', txt: 'Ação urgente — revisar cadastro' };
    if (elGF) { elGF.className = 'sc-kpi-footer ' + statusG.cls; elGF.innerHTML = `${statusG.icon} ${statusG.txt}`; }
  }
}

// ============================================================
// MINI-KPIs DOS HEADERS EXECUTIVOS — atualiza junto com scorecard
// ============================================================
(function() {
  const _origAtualizarScorecard = typeof atualizarScorecard === 'function' ? atualizarScorecard : null;
  if (!_origAtualizarScorecard) return;

  atualizarScorecard = function() {
    // Chama a função original primeiro
    _origAtualizarScorecard.apply(this, arguments);

    // Recalcula os valores necessários para os mini-KPIs dos headers
    try {
      const dados = filtrarDadosConsumo();
      if (!dados || !dados.length) return;

      const metrica = document.getElementById('filtro-consumo-metrica')?.value || 'quantidade';
      const agg = agregarPorCodMes(dados);
      const meses = mesesDados(dados);

      const totais = Object.entries(agg)
        .map(([cod, codMap]) => ({ cod, total: totalCod(codMap, meses, metrica) }))
        .filter(t => t.total > 0)
        .sort((a, b) => b.total - a.total);

      // --- Header: Portfólio ---
      const totalCodigos = totais.length;
      let acum = 0, nucleoCount = 0;
      const totalGeral = totais.reduce((s, t) => s + t.total, 0);
      for (const t of totais) {
        acum += t.total;
        nucleoCount++;
        if (acum / totalGeral >= 0.8) break;
      }
      const hdCod = document.getElementById('hd-portfolio-codigos');
      const hdPareto = document.getElementById('hd-portfolio-pareto');
      if (hdCod) hdCod.textContent = totalCodigos.toLocaleString('pt-BR');
      if (hdPareto) hdPareto.textContent = nucleoCount;

      // --- Header: Núcleo (tendências) ---
      const metade = Math.floor(meses.length / 2);
      const recentes = meses.slice(-Math.min(3, metade) - 1);
      const anteriores = meses.slice(-Math.min(6, meses.length), -Math.min(3, metade) - 1);
      let altaCount = 0, quedaCount = 0;
      totais.forEach(({ cod }) => {
        const codMap = agg[cod];
        const rec = totalCod(codMap, recentes, metrica);
        const ant = totalCod(codMap, anteriores, metrica);
        if (ant > 0 && rec > ant * 1.15) altaCount++;
        else if (ant > 0 && rec < ant * 0.85) quedaCount++;
        else if (ant === 0 && rec > 0) altaCount++;
      });
      const hdAlta = document.getElementById('hd-nucleo-alta');
      const hdQueda = document.getElementById('hd-nucleo-queda');
      if (hdAlta) hdAlta.textContent = altaCount;
      if (hdQueda) hdQueda.textContent = quedaCount;

      // --- Header: Gestão ---
      const mediaGeral = totais.length ? totais.reduce((s, t) => s + t.total, 0) / totais.length : 0;
      const totalMeses = meses.length;
      const candidatasCount = totais.filter(({ cod, total }) => {
        const codMap = agg[cod];
const mesesAtivos = meses.filter(
    mes =>
        obterValorAgregadoConsumo(
            codMap[mes],
            metrica
        ) > 0
).length;
        const muitaInatividade = (totalMeses - mesesAtivos) / (totalMeses || 1) > 0.5;
        const rec = totalCod(codMap, recentes, metrica);
        const ant = totalCod(codMap, anteriores, metrica);
        const emQueda = ant > 0 && rec < ant * 0.8;
        const baixoConsumo = total < mediaGeral;
        return [baixoConsumo, muitaInatividade, emQueda].filter(Boolean).length >= 2;
      }).length;

      const hdCand = document.getElementById('hd-gestao-cand');
      if (hdCand) hdCand.textContent = candidatasCount.toLocaleString('pt-BR');

      // Badge de urgência dinâmica
      const urgBadge = document.getElementById('hd-gestao-urgencia');
      if (urgBadge) {
        if (candidatasCount > 50) {
          urgBadge.textContent = `⚠ ${candidatasCount} p/ Exclusão`;
          urgBadge.style.animation = 'urgentPulse 2s ease-in-out infinite';
        } else if (candidatasCount > 0) {
          urgBadge.textContent = `${candidatasCount} Candidatas`;
          urgBadge.style.animation = '';
        } else {
          urgBadge.textContent = 'Cadastro Limpo';
          urgBadge.style.animation = '';
        }
      }

      // Selecionadas (atualizado pelo checkbox existente)
      const hdSel = document.getElementById('hd-gestao-sel');
      if (hdSel) {
        const sel = document.querySelectorAll('.chk-candidata:checked').length;
        hdSel.textContent = sel;
      }

    } catch(e) {
      // Silencia erros de dados ainda não carregados
    }
  };
})();

// ============================================================
// DRILL-DOWN MODAL
// ============================================================
function abrirDrillDown({ titulo, subtitulo, icone, corIcone, filtros, corpo }) {
  let modal = document.getElementById('modal-drilldown');
  if (!modal) {
    modal = document.createElement('div');
    modal.id        = 'modal-drilldown';
    modal.className = 'modal-overlay';
    modal.innerHTML = `
      <div class="modal-drilldown-container" role="dialog" aria-modal="true">
        <div class="modal-drilldown-header">
          <div class="modal-drilldown-title-group">
            <span id="dd-icon" class="modal-drilldown-icon"></span>
            <div>
              <div id="dd-title" class="modal-drilldown-title"></div>
              <div id="dd-subtitle" class="modal-drilldown-subtitle"></div>
            </div>
          </div>
          <button class="modal-drilldown-close" onclick="fecharDrillDown()" aria-label="Fechar">
            <i class="fas fa-times"></i>
          </button>
        </div>
        <div id="dd-filters" class="modal-drilldown-filters" style="display:none"></div>
        <div id="dd-body" class="modal-drilldown-body"></div>
      </div>`;
    document.body.appendChild(modal);
    modal.addEventListener('click', e => { if (e.target === modal) fecharDrillDown(); });
    // ESC registrado uma única vez no document com flag para evitar duplicatas
    if (!document._drillEscRegistered) {
      document._drillEscRegistered = true;
      document.addEventListener('keydown', e => { if (e.key === 'Escape') fecharDrillDown(); });
    }
  }

  document.getElementById('dd-title').textContent    = titulo;
  document.getElementById('dd-subtitle').textContent = subtitulo || '';
  document.getElementById('dd-icon').innerHTML       = `<i class="${icone}" style="color:${corIcone}"></i>`;

  const ddFilters = document.getElementById('dd-filters');
  if (filtros) { ddFilters.style.display = 'flex'; ddFilters.innerHTML = filtros; }
  else         { ddFilters.style.display = 'none'; }
  document.getElementById('dd-body').innerHTML = corpo;

  const container = modal.querySelector('.modal-drilldown-container');
  container.style.opacity    = '0';
  container.style.transform  = 'translateY(18px) scale(0.97)';
  container.style.transition = 'none';
  modal.style.display = 'flex';
  modal.classList.add('open');
  document.body.style.overflow = 'hidden';

  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      container.style.transition = 'opacity 0.28s ease, transform 0.32s cubic-bezier(0.16,1,0.3,1)';
      container.style.opacity    = '1';
      container.style.transform  = 'translateY(0) scale(1)';
    });
  });

  modal.querySelectorAll('[data-countup]').forEach(el => {
    const val = parseFloat(el.dataset.countup);
    if (!isNaN(val)) countUp(el, val);
  });
}

function fecharDrillDown() {
  const modal = document.getElementById('modal-drilldown');
  if (!modal) return;
  const container = modal.querySelector('.modal-drilldown-container');
  if (container) {
    // Remove TODOS os estilos inline de transição/animação antes de esconder
    container.style.transition = 'none';
    container.style.animation  = 'none';
    container.style.opacity    = '';
    container.style.transform  = '';
  }
  modal.classList.remove('open');
  modal.style.display = 'none';
  document.body.style.overflow = '';
}

document.addEventListener('keydown', function(e) {
  if (e.key === 'Escape') fecharDrillDown();
});

document.addEventListener('click', function(e) {
  const modal = document.getElementById('modal-drilldown');
  if (modal && e.target === modal) fecharDrillDown();
});

// ── Drill-Down: INTELIGÊNCIA DE PORTFÓLIO ───────────────────
function abrirDrillPortfolio() {
  const dados    = filtrarDadosConsumo();
  const metrica  = document.getElementById('filtro-consumo-metrica')?.value || 'quantidade';
  const unidade  = metrica === 'quantidade' ? 'un' : 'ped';
  const agg      = agregarPorCodMes(dados);
  const meses    = mesesDados(dados);
  const totais   = Object.entries(agg)
    .map(([cod, codMap]) => ({ cod, total: totalCod(codMap, meses, metrica) }))
    .filter(t => t.total > 0)
    .sort((a, b) => b.total - a.total);
  const totalGeral = totais.reduce((s, t) => s + t.total, 0);

  let acum = 0, nucleoCount = 0;
  const items = totais.slice(0, 60).map(t => {
    acum += t.total;
    const percAcum = totalGeral ? (acum / totalGeral * 100).toFixed(1) : 0;
    const noNucleo = (acum - t.total) / (totalGeral || 1) < 0.8;
    if (noNucleo) nucleoCount++;
    const barW = totais[0]?.total ? (t.total / totais[0].total * 100).toFixed(1) : 0;
    return `<div class="dd-row ${noNucleo ? 'dd-row-nucleo' : ''}">
      <span class="dd-row-cod">${t.cod}</span>
      <div class="dd-bar-wrap"><div class="dd-bar" style="width:${barW}%;background:${noNucleo ? '#16a34a' : '#e60000'}"></div></div>
      <span class="dd-row-val">${t.total.toLocaleString('pt-BR')} ${unidade}</span>
      <span class="dd-row-acum" style="color:${noNucleo ? '#16a34a' : '#94a3b8'}">${percAcum}%</span>
    </div>`;
  }).join('');

  const percNucleo = totais.length ? (nucleoCount / totais.length * 100).toFixed(0) : 0;

  abrirDrillDown({
    titulo:    'Inteligência de Portfólio',
    subtitulo: `Concentração 80/20 — ${meses.length} períodos analisados`,
    icone:     'fas fa-chart-pie',
    corIcone:  '#16a34a',
    filtros: `<div class="dd-filter-info">
      <span class="dd-badge" style="background:rgba(22,163,74,.12);color:#15803d">
        <i class="fas fa-star"></i> Núcleo 80%: <strong>${nucleoCount} chapas</strong> (${percNucleo}% do mix)
      </span>
      <span class="dd-badge" style="background:#f8fafc;color:#64748b">
        <i class="fas fa-hashtag"></i> Total ativo: <strong>${totais.length} códigos</strong>
      </span>
      <span class="dd-badge" style="background:#f8fafc;color:#64748b">
        <i class="fas fa-layer-group"></i> Volume: <strong>${totalGeral.toLocaleString('pt-BR')}</strong> ${unidade}
      </span>
    </div>`,
    corpo: `
      <div class="dd-pareto-legend">
        <span><span style="display:inline-block;width:10px;height:10px;background:#16a34a;border-radius:2px;margin-right:4px"></span>Núcleo 80%</span>
        <span><span style="display:inline-block;width:10px;height:10px;background:#e60000;border-radius:2px;margin-right:4px"></span>Cauda (revisão)</span>
      </div>
      <div class="dd-pareto-header"><span>Código</span><span>Participação</span><span>Total</span><span>Acumulado</span></div>
      <div class="dd-rows-scroll">${items || '<div class="intel-empty">Sem dados no período filtrado</div>'}</div>`
  });
}

// ── Drill-Down: NÚCLEO ESTRATÉGICO ──────────────────────────
function abrirDrillNucleo() {
  const dados    = filtrarDadosConsumo();
  const metrica  = document.getElementById('filtro-consumo-metrica')?.value || 'quantidade';
  const unidade  = metrica === 'quantidade' ? 'un' : 'ped';
  const agg      = agregarPorCodMes(dados);
  const meses    = mesesDados(dados);

  if (meses.length < 2) {
    abrirDrillDown({ titulo: 'Núcleo Estratégico', subtitulo: 'Dados insuficientes',
      icone: 'fas fa-crosshairs', corIcone: '#2563eb',
      corpo: '<div class="intel-empty" style="padding:40px">Necessário ao menos 2 meses de dados.</div>' });
    return;
  }

  const recentes   = _sliceRecentes(meses);
  const anteriores = _sliceAnteriores(meses);

  const resultados = Object.entries(agg).map(([cod, codMap]) => {
    const rec   = totalCod(codMap, recentes, metrica);
    const ant   = totalCod(codMap, anteriores, metrica);
    const total = totalCod(codMap, meses, metrica);
    let trend = '→', cor = '#64748b', bg = 'transparent';
    if (ant > 0) {
      if (rec > ant * 1.15)       { trend = '▲'; cor = '#16a34a'; bg = 'rgba(22,163,74,.06)'; }
      else if (rec < ant * 0.85)  { trend = '▼'; cor = '#dc2626'; bg = 'rgba(220,38,38,.06)'; }
    } else if (rec > 0)           { trend = '▲'; cor = '#16a34a'; bg = 'rgba(22,163,74,.06)'; }
    return { cod, total, rec, ant, trend, cor, bg };
  }).filter(t => t.total > 0).sort((a, b) => b.total - a.total);

  const emAlta   = resultados.filter(t => t.trend === '▲').length;
  const emQueda  = resultados.filter(t => t.trend === '▼').length;
  const maxTotal = resultados[0]?.total || 1;

  const items = resultados.slice(0, 60).map(t =>
    `<div class="dd-row" style="background:${t.bg}">
      <span class="dd-row-cod">${t.cod}</span>
      <div class="dd-bar-wrap"><div class="dd-bar" style="width:${(t.total / maxTotal * 100).toFixed(1)}%;background:#2563eb"></div></div>
      <span class="dd-row-val">${t.total.toLocaleString('pt-BR')} ${unidade}</span>
      <span class="dd-trend-badge" style="color:${t.cor};font-weight:700">${t.trend}</span>
    </div>`
  ).join('');

  abrirDrillDown({
    titulo:    'Núcleo Estratégico',
    subtitulo: `Tendência — ${recentes.length} meses recentes vs ${anteriores.length} anteriores`,
    icone:     'fas fa-crosshairs',
    corIcone:  '#2563eb',
    filtros: `<div class="dd-filter-info">
      <span class="dd-badge" style="background:rgba(22,163,74,.12);color:#15803d">
        <i class="fas fa-arrow-trend-up"></i> Em alta: <strong>${emAlta}</strong>
      </span>
      <span class="dd-badge" style="background:rgba(220,38,38,.12);color:#b91c1c">
        <i class="fas fa-arrow-trend-down"></i> Em queda: <strong>${emQueda}</strong>
      </span>
      <span class="dd-badge" style="background:#f8fafc;color:#64748b">
        <i class="fas fa-minus"></i> Estável: <strong>${resultados.length - emAlta - emQueda}</strong>
      </span>
    </div>`,
    corpo: `
      <div class="dd-pareto-header"><span>Código</span><span>Volume</span><span>Total</span><span>Tend.</span></div>
      <div class="dd-rows-scroll">${items || '<div class="intel-empty">Sem dados</div>'}</div>`
  });
}

// ── Drill-Down: GESTÃO & AÇÃO ────────────────────────────────
function abrirDrillGestao() {
  const dados    = filtrarDadosConsumo();
  const metrica  = document.getElementById('filtro-consumo-metrica')?.value || 'quantidade';
  const unidade  = metrica === 'quantidade' ? 'un' : 'ped';
  const agg      = agregarPorCodMes(dados);
  const meses    = mesesDados(dados);

  const totais = Object.entries(agg)
    .map(([cod, codMap]) => ({ cod, total: totalCod(codMap, meses, metrica), codMap }))
    .filter(t => t.total > 0)
    .sort((a, b) => b.total - a.total);

  const mediaGeral = totais.length ? totais.reduce((s, t) => s + t.total, 0) / totais.length : 0;
  const recentes   = _sliceRecentes(meses);
  const anteriores = _sliceAnteriores(meses);

  const candidatas = totais.filter(({ total, codMap }) => {
const mesesAtivos = meses.filter(
    mes =>
        obterValorAgregadoConsumo(
            codMap[mes],
            metrica
        ) > 0
).length;
    const muitaInatividade = (meses.length - mesesAtivos) / (meses.length || 1) > 0.5;
    const rec = totalCod(codMap, recentes, metrica);
    const ant = totalCod(codMap, anteriores, metrica);
    return [total < mediaGeral, muitaInatividade, ant > 0 && rec < ant * 0.8].filter(Boolean).length >= 2;
  });

  // Diversidade por fábrica — usa codigo_chapa (campo correto)
  const fabSet = {};
  dados.forEach(r => {
    if (!r.fabrica || !r.codigo_chapa) return;
    const f = r.fabrica.trim();
    if (!fabSet[f]) fabSet[f] = new Set();
    fabSet[f].add(r.codigo_chapa);
  });
  const fabRanking = Object.entries(fabSet)
    .map(([fab, cods]) => ({ fab, n: cods.size }))
    .sort((a, b) => b.n - a.n)
    .slice(0, 8);
  const maxFab = fabRanking[0]?.n || 1;

  const fabItems = fabRanking.map(f =>
    `<div class="dd-row" style="grid-template-columns:130px 1fr 60px">
      <span class="dd-row-cod">${f.fab
        .replace('VOTUPORANGA I', 'VTG I')
        .replace('VOTUPORANGA II', 'VTG II')
        .replace('VOTUPORANGA IV', 'VTG IV')
        .replace('MIRASSOL', 'MRL')
        .replace('RIO PRETO', 'RTP')
        .replace('APARECIDA DO TABOADO', 'APC')}</span>
      <div class="dd-bar-wrap"><div class="dd-bar" style="width:${(f.n / maxFab * 100).toFixed(1)}%;background:#7c3aed"></div></div>
      <span class="dd-row-val">${f.n} cód.</span>
    </div>`
  ).join('');

  const candItems = candidatas.slice(0, 30).map(({ cod, total }) =>
    `<div class="dd-row" style="grid-template-columns:120px 1fr auto;background:rgba(245,158,11,.04)">
      <span class="dd-row-cod">${cod}</span>
      <span class="dd-row-val" style="color:#d97706">${total.toLocaleString('pt-BR')} ${unidade}</span>
      <span class="dd-badge" style="background:rgba(245,158,11,.12);color:#92400e;font-size:0.68rem">Candidata exclusão</span>
    </div>`
  ).join('') || '<div class="intel-empty" style="padding:20px">Nenhuma candidata no período</div>';

  abrirDrillDown({
    titulo:    'Gestão & Ação',
    subtitulo: `${candidatas.length} candidatas à exclusão identificadas`,
    icone:     'fas fa-bolt',
    corIcone:  '#d97706',
    filtros: `<div class="dd-filter-info">
      <span class="dd-badge" style="background:rgba(245,158,11,.12);color:#92400e">
        <i class="fas fa-trash-can"></i> Candidatas exclusão: <strong>${candidatas.length}</strong>
      </span>
      <span class="dd-badge" style="background:rgba(124,58,237,.12);color:#6d28d9">
        <i class="fas fa-industry"></i> Unidades ativas: <strong>${fabRanking.length}</strong>
      </span>
      <span class="dd-badge" style="background:#f8fafc;color:#64748b">
        <i class="fas fa-layer-group"></i> Média consumo:
        <strong>${Math.round(mediaGeral).toLocaleString('pt-BR')}</strong> ${unidade}
      </span>
    </div>`,
    corpo: `
      <div class="dd-section-title"><i class="fas fa-industry"></i> Diversidade por Unidade</div>
      <div class="dd-rows-scroll" style="max-height:200px">
        ${fabItems || '<div class="intel-empty">Sem dados</div>'}
      </div>
      <div class="dd-section-title" style="margin-top:16px">
        <i class="fas fa-trash-can-arrow-up"></i> Candidatas à Exclusão (Top 30)
      </div>
      <div class="dd-rows-scroll" style="max-height:260px">${candItems}</div>`
  });
}

// ============================================================
// INICIALIZAÇÃO: botões drill-down + tooltips + scorecard
// ============================================================
(function inicializarVisaoEstrategica() {
  function setupDrillBtns() {
    const drillMap = [
      { id: 'intel-card-portfolio', fn: 'abrirDrillPortfolio' },
      { id: 'intel-card-nucleo',    fn: 'abrirDrillNucleo'    },
      { id: 'intel-card-gestao',    fn: 'abrirDrillGestao'    },
    ];
    drillMap.forEach(({ id, fn }) => {
      const card = document.getElementById(id);
      if (!card) return;
      if (card.querySelector('.intel-drill-btn')) return;
      const header = card.querySelector('.intel-card-header');
      if (!header) return;

      const btn = document.createElement('button');
      btn.className = 'intel-drill-btn';
      btn.title     = 'Ver análise detalhada';
      btn.innerHTML = '<i class="fas fa-expand-alt"></i>';
      btn.addEventListener('click', e => { e.stopPropagation(); window[fn](); });
      header.style.position = 'relative';
      header.appendChild(btn);
    });
  }

  function setupKpiDrillClick() {
    [
      { id: 'sc-nucleo',    fn: abrirDrillPortfolio },
      { id: 'sc-tendencia', fn: abrirDrillNucleo    },
      { id: 'sc-gestao',    fn: abrirDrillGestao    },
    ].forEach(({ id, fn }) => {
      const card = document.getElementById(id);
      if (!card) return;
      card.style.cursor = 'pointer';
      card.title = 'Clique para ver análise detalhada';
      card.addEventListener('click', () => fn());
    });
  }

  function setupKpiTooltips() {
    document.querySelectorAll('#aba-consumo .kpi-dash-card').forEach(card => {
      card.style.position = 'relative';
      let tooltipEl = null;
      card.addEventListener('mouseenter', function () {
        if (tooltipEl) return;
        const label = this.querySelector('.kpi-dash-label')?.textContent || '';
        const val   = this.querySelector('.kpi-dash-value')?.textContent || '';
        const sub   = this.querySelector('.kpi-dash-sub')?.textContent   || '';
        tooltipEl = document.createElement('div');
        tooltipEl.className = 'kpi-tooltip visible';
        tooltipEl.innerHTML = `<strong>${label}</strong><br>
          <span style="font-size:1.05rem;font-weight:700">${val}</span><br>
          <span style="color:#94a3b8;font-size:0.72rem">${sub}</span>`;
        this.appendChild(tooltipEl);
      });
      card.addEventListener('mouseleave', function () {
        if (tooltipEl) { tooltipEl.remove(); tooltipEl = null; }
      });
    });
  }

  function setupSubsecTooltips() {
    const helpMap = {
      'Concentração 80/20':         'As chapas que representam 80% do consumo total. Foco no núcleo reduz complexidade de estoque.',
      'Comparativo entre Unidades': 'Veja como um mesmo código é consumido de forma diferente entre as fábricas.',
      'Score de Padronização':      'Mede quantas unidades compartilham os mesmos códigos. Score alto = mix padronizado.',
      'Tendência de Consumo':       'Compara os últimos 3 meses com os 3 anteriores. ▲ crescendo ▼ caindo.',
      'Inatividade por Chapa':      'Meses sem nenhum consumo da chapa dentro do período filtrado.',
      'Candidatas à Exclusão':      'Chapas com baixo consumo, alta inatividade e tendência de queda simultâneos.',
      'Diversidade':                'Quantidade de códigos distintos por unidade fabril. Alta diversidade pode indicar falta de padronização.',
    };

    document.querySelectorAll('.intel-subsec-title').forEach(title => {
      const text = title.textContent.trim();
      let helpText = '';
      for (const key in helpMap) {
        if (text.includes(key)) { helpText = helpMap[key]; break; }
      }
      if (!helpText || title.querySelector('.intel-subsec-info')) return;

      const btn = document.createElement('span');
      btn.className = 'intel-subsec-info';
      btn.innerHTML = '<i class="fas fa-circle-info"></i>';
      let tip = null;
      btn.addEventListener('mouseenter', function () {
        tip = document.createElement('div');
        tip.className      = 'intel-help-tooltip';
        tip.textContent    = helpText;
        tip.style.opacity  = '1';
        document.body.appendChild(tip);
        const rect     = this.getBoundingClientRect();
        tip.style.top  = (rect.bottom + window.scrollY + 6) + 'px';
        tip.style.left = Math.min(rect.left + window.scrollX, window.innerWidth - 260) + 'px';
      });
      btn.addEventListener('mouseleave', () => { if (tip) { tip.remove(); tip = null; } });
      title.appendChild(btn);
    });
  }

  function run() {
    setupDrillBtns();
    setupKpiDrillClick();
    setupKpiTooltips();
    setTimeout(setupSubsecTooltips, 600);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', run);
  } else {
    run();
  }
})();

function hookRenderizarConsumo() {
  if (typeof renderizarConsumo !== 'function') return;

  const orig = renderizarConsumo;

  renderizarConsumo = function () {
    orig.apply(this, arguments);

    requestAnimationFrame(() => {
      // Remove a animação de contagem dos KPIs da aba Consumo.
      // Mantém os valores já definidos em renderizarConsumo() com innerText direto.
      ['kpi-consumo-total', 'kpi-consumo-codigos', 'kpi-consumo-obsoletas'].forEach(id => {
        const el = document.getElementById(id);
        if (!el) return;

        const valorAtual = el.getAttribute('data-val') ?? el.textContent ?? '';
        el.textContent = valorAtual;
      });
    });
  };
}

function resetarErrosCadastro() {
    const todosCampos = [
        'chapaCodigo', 'chapaMaterial', 'chapaBitola', 'chapaLargura', 'chapaComprimento',
        'bobinaCodigo', 'bobinaMaterial', 'bobinaBitola', 'bobinaLargura'
    ];
    const todosErros = [
        'errChapaCodigo', 'errChapaMaterial', 'errChapaBitola', 'errChapaLargura', 'errChapaComprimento',
        'errBobinaCodigo', 'errBobinaMaterial', 'errBobinaBitola', 'errBobinaLargura'
    ];

    todosCampos.forEach(id => {
        const el = document.getElementById(id);
        if (el) el.classList.remove('input-error');
    });

    todosErros.forEach(id => {
        const el = document.getElementById(id);
        if (el) el.style.display = 'none';
    });
}

// ---- TOOLTIP DE CHAPA NOS BLOCOS DE INTELIGÊNCIA ----
function _mostrarTooltipChapa(e, cod, el) {
    const chapaInfo = chapasOriginais?.find(ch => ch.codigo === cod);
    const conteudo = chapaInfo
        ? `<div style="font-weight:700;color:#0f172a;margin-bottom:8px;font-size:0.88rem">
               <i class="fas fa-hashtag" style="color:#e60000;margin-right:6px"></i>${cod}
           </div>
           <div style="display:grid;grid-template-columns:1fr 1fr;gap:6px;margin-top:4px">
               <div><span style="color:#94a3b8;font-size:0.72rem">MATERIAL</span><br><strong>${chapaInfo.material}</strong></div>
               <div><span style="color:#94a3b8;font-size:0.72rem">BITOLA</span><br><strong>${chapaInfo.bitola}mm</strong></div>
               <div style="margin-top:4px"><span style="color:#94a3b8;font-size:0.72rem">LARGURA</span><br><strong>${chapaInfo.largura}mm</strong></div>
               <div style="margin-top:4px"><span style="color:#94a3b8;font-size:0.72rem">COMPRIMENTO</span><br><strong>${chapaInfo.comprimento}mm</strong></div>
           </div>`
        : `<div style="font-weight:700;color:#0f172a">${cod}</div>
           <div style="color:#94a3b8;font-size:0.75rem;margin-top:4px">Chapa não encontrada no cadastro.</div>`;
    mostrarCardHeatmap(e, conteudo, el);
}

document.addEventListener('mouseover', function(e) {
    // Cobre: .intel-row-code (Portfólio, Última Data) e .intel-row-cod (Tendência de Queda)
    const elCod = e.target.closest('.intel-row-code, .intel-row-cod');
    if (elCod) {
        const cod = elCod.textContent.trim();
        if (cod) _mostrarTooltipChapa(e, cod, elCod);
        return;
    }
    // Cobre: Candidatas à Exclusão (label com data-cod)
    const elLabel = e.target.closest('.intel-check-row[data-cod]');
    if (elLabel) {
        const cod = elLabel.dataset.cod?.trim();
        if (cod) _mostrarTooltipChapa(e, cod, elLabel);
    }
});

document.addEventListener('mouseout', function(e) {
    const saindo = e.target.closest('.intel-row-code, .intel-row-cod, .intel-check-row[data-cod]');
    if (!saindo) return;
    const indo = e.relatedTarget?.closest('.intel-row-code, .intel-row-cod, .intel-check-row[data-cod]');
    if (!indo) {
        const card = document.getElementById('heatmap-card-flutuante');
        if (card) card.remove();
    }
});

// ─── MULTI-SELECT CHAPAS ─────────────────────────────────────────
let chapasSelConsumo = new Set(); // vazio = todas

function popularFiltroChapas() {
    const lista = document.getElementById('ms-lista');
    if (!lista) return;

    const fabrica = document.getElementById('filtro-consumo-fabrica')?.value;
    const ano = document.getElementById('filtro-consumo-ano')?.value;
    const mes = document.getElementById('filtro-consumo-mes')?.value;

    const base = consumoDados.filter(r => {
        const d = r.data_sol;
        if (!d || !r.codigo_chapa) return false;

        const okFab = !fabrica || fabrica === 'Todas' || fabrica === 'Todas as fábricas'
            ? true
            : r.fabrica?.toUpperCase() === fabrica.toUpperCase();

        const okAno = !ano || ano === 'Todos' ? true : d.startsWith(ano);
        const okMes = !mes || mes === 'Todos' ? true : d.slice(5, 7) === mes;

        return okFab && okAno && okMes;
    });

    const rankingMap = {};
    base.forEach(r => {
        const cod = String(r.codigo_chapa || '').trim();
        if (!cod) return;

        if (!rankingMap[cod]) rankingMap[cod] = { freq: 0, qtd: 0 };
        rankingMap[cod].freq += 1;
        rankingMap[cod].qtd += Number(r.quantidade || 0);
    });

    const ranking = Object.entries(rankingMap)
        .map(([cod, info]) => ({ cod, ...info }))
        .sort((a, b) => {
            if (b.freq !== a.freq) return b.freq - a.freq;
            if (b.qtd !== a.qtd) return b.qtd - a.qtd;
            return a.cod.localeCompare(b.cod);
        });

    lista.innerHTML = ranking.map(item => `
        <label class="ms-item" data-freq="${item.freq}" data-qtd="${item.qtd}">
            <input
                type="checkbox"
                value="${item.cod}"
                ${(chapasSelConsumo.size === 0 || chapasSelConsumo.has(item.cod)) ? 'checked' : ''}
                onchange="toggleChapa('${item.cod.replace(/'/g, "\\'")}', this.checked)"
            >
            <span title="${item.cod}">
                ${item.cod}
                <small style="color:#94a3b8; font-size:0.70rem; margin-left:6px;">
                    ${item.freq}x &nbsp;·&nbsp; ${item.qtd.toLocaleString('pt-BR')} un.
                </small>
            </span>
        </label>
    `).join('');

    atualizarContador();
    atualizarLabelChapas();
}

function toggleChapa(cod, marcado) {
    if (chapasSelConsumo.has('__nenhuma__')) chapasSelConsumo.clear();

    if (chapasSelConsumo.size === 0 && !marcado) {
        // Primeira desmarcação: popula com todos exceto o desmarcado
        document.querySelectorAll('#ms-lista input[type=checkbox]')
            .forEach(c => { if (c.value !== cod) chapasSelConsumo.add(c.value); });
    } else if (marcado) {
        chapasSelConsumo.add(cod);
    } else {
        chapasSelConsumo.delete(cod);
    }

    // Todos marcados novamente? Volta ao Set vazio (= todas)
    const total = document.querySelectorAll('#ms-lista input[type=checkbox]').length;
    if (chapasSelConsumo.size === total) chapasSelConsumo.clear();

    atualizarLabelChapas();
    atualizarContador();
    renderizarConsumo();
}

function acaoTodasChapas(selecionar) {
    chapasSelConsumo.clear();
    if (!selecionar) chapasSelConsumo.add('__nenhuma__');

    document.querySelectorAll('#ms-lista input[type=checkbox]')
        .forEach(c => c.checked = selecionar);

    atualizarLabelChapas();
    atualizarContador();
    renderizarConsumo();
}

function atualizarContador() {
    const el = document.getElementById('ms-contador');
    if (!el) return;
    if (chapasSelConsumo.has('__nenhuma__')) {
        el.textContent = 'Nenhuma selecionada';
        return;
    }
    const total = document.querySelectorAll('#ms-lista input[type=checkbox]').length;
    const n = chapasSelConsumo.size === 0 ? total : chapasSelConsumo.size;
    el.textContent = `${n} de ${total} selecionada${n !== 1 ? 's' : ''}`;
}

function atualizarLabelChapas() {
    const el = document.getElementById('ms-label');
    const trigger = document.getElementById('ms-trigger');
    if (!el) return;

    if (chapasSelConsumo.has('__nenhuma__')) {
        el.textContent = 'Nenhuma selecionada';
        trigger?.classList.add('ms-ativo');
        return;
    }
    const n = chapasSelConsumo.size;
    if (n === 0) {
        el.textContent = 'Todas as chapas';
        trigger?.classList.remove('ms-ativo');
    } else {
        el.textContent = `${n} chapa${n > 1 ? 's' : ''} selecionada${n > 1 ? 's' : ''}`;
        trigger?.classList.add('ms-ativo');
    }
}

function filtrarListaChapas(termo) {
    const t = termo.toLowerCase();
    document.querySelectorAll('#ms-lista .ms-item').forEach(label => {
        const val = label.querySelector('input')?.value?.toLowerCase() || '';
        label.style.display = val.includes(t) ? '' : 'none';
    });
}

function toggleFiltroChapas(e) {
    e.stopPropagation();
    const dd = document.getElementById('ms-dropdown');
    const arrow = document.getElementById('ms-arrow');
    const trigger = document.getElementById('ms-trigger');
    const aberto = dd.style.display === 'block';

    if (aberto) {
        dd.style.display = 'none';
        arrow.style.transform = '';
        return;
    }

    // Move o dropdown para o body (sai de qualquer contexto de empilhamento)
    if (dd.parentElement !== document.body) {
        document.body.appendChild(dd);
    }

    // Posiciona exatamente abaixo do trigger
    const rect = trigger.getBoundingClientRect();
    dd.style.position = 'fixed';
    dd.style.top      = (rect.bottom + 6) + 'px';
    dd.style.left     = rect.left + 'px';
    dd.style.width    = '280px';
    dd.style.zIndex   = '2147483647'; // máximo possível
    dd.style.display  = 'block';
    arrow.style.transform = 'rotate(180deg)';

    popularFiltroChapas();
    const busca = document.getElementById('ms-busca');
    if (busca) { busca.value = ''; filtrarListaChapas(''); busca.focus(); }
}

// ─── LISTENERS GLOBAIS DO MULTI-SELECT ─────────────────
document.addEventListener('click', function(e) {
    const dd = document.getElementById('ms-dropdown');
    const trigger = document.getElementById('ms-trigger');
    if (dd && dd.style.display === 'block' &&
        !dd.contains(e.target) && !trigger?.contains(e.target)) {
        dd.style.display = 'none';
        document.getElementById('ms-arrow').style.transform = '';
    }
});

document.addEventListener('scroll', function(e) {
    const dd = document.getElementById('ms-dropdown');
    if (!dd || dd.style.display !== 'block') return;
    
    // Se o scroll veio de dentro do próprio dropdown, ignora
    if (dd.contains(e.target)) return;
    
    dd.style.display = 'none';
    const arrow = document.getElementById('ms-arrow');
    if (arrow) arrow.style.transform = '';
}, true);

// ───────────────── GRÁFICO DE TENDÊNCIAS ───────────────── //
let graficoConsumoTendencia = null;
let tendenciaRecorrenteInit = false;
let tendenciaRecorrenteRenderToken = 0;
let tendenciaRecorrenteAtualizando = false;

function getRowCodigoConsumo(row) {
    return String(row?.codigo_chapa ?? row?.codigochapa ?? '').trim().toUpperCase();
}

function getRowDataConsumo(row) {
    return String(row?.data_sol ?? row?.datasol ?? '').trim();
}

function getRowFabricaConsumo(row) {
    return normalizarNomeFabrica(
        row?.fabrica ?? ''
    );
}

function getConsumoDadosValidos() {
    return (
        typeof consumoDados !== 'undefined' &&
        Array.isArray(consumoDados)
    )
        ? consumoDados
        : [];
}

function getFiltroTendenciaFabrica() {
    return document.getElementById(
        'filtro-tendencia-fabrica'
    );
}

function getFiltroTendenciaCodigo() {
    return document.getElementById(
        'filtro-tendencia-codigo'
    );
}

function destruirGraficoTendencia() {
    if (graficoConsumoTendencia) {
        graficoConsumoTendencia.destroy();
        graficoConsumoTendencia = null;
    }
}

function setTrendLoading(isLoading) {
    const sk =
        document.getElementById(
            'consumo-tendencia-skeleton'
        );

    const wrap =
        document.getElementById(
            'consumo-tendencia-wrap'
        );

    const empty =
        document.getElementById(
            'consumo-tendencia-empty'
        );

    const meta =
        document.getElementById(
            'consumo-tendencia-meta'
        );

    const sugestao =
        document.getElementById(
            'consumo-tendencia-sugestao'
        );

    if (sk) {
        sk.style.display =
            isLoading
                ? 'block'
                : 'none';
    }

    if (empty) {
        empty.style.display = 'none';
    }

    if (meta) {
        meta.style.display = 'none';
    }

    if (sugestao) {
        sugestao.style.display = 'none';
    }

    if (
        wrap &&
        isLoading
    ) {
        wrap.style.display = 'none';
    }

    if (wrap) {
        wrap.style.visibility = 'visible';
        wrap.style.opacity = '1';
    }
}

function obterFabricaAtivaTendencia() {
    return normalizarNomeFabrica(
        getFiltroTendenciaFabrica()?.value
    );
}

function obterCodigoAtivoTendencia() {
    return String(
        getFiltroTendenciaCodigo()?.value ||
        ''
    )
        .trim()
        .toUpperCase();
}

function filtrarBaseTendencia() {
    const fabricaSelecionada =
        obterFabricaAtivaTendencia();

    const dadosOriginais =
        getConsumoDadosValidos();

    return dadosOriginais.filter(r => {
        const data =
            getRowDataConsumo(r);

        const codigo =
            getRowCodigoConsumo(r);

        const fabrica =
            getRowFabricaConsumo(r);

        if (
            !data ||
            !codigo
        ) {
            return false;
        }

        if (!fabricaSelecionada) {
            return true;
        }

        return (
            fabrica === fabricaSelecionada
        );
    });
}

function popularFiltroFabricaTendencia() {
    preencherSelectFabricaConsumo(
        'filtro-tendencia-fabrica'
    );
}

function popularFiltroRecorrente() {
    sincronizarCodigoTendencia({
        preferirAtual: true,
        fecharDropdown: false
    });
}

function buildMonthlySeries(
    rows,
    codigo
) {
    const filtrados =
        rows.filter(r => {
            const cod =
                getRowCodigoConsumo(r);

            const data =
                getRowDataConsumo(r);

            return (
                cod === codigo &&
                !!data
            );
        });

    const mapa = {};

    filtrados.forEach(r => {
        const data =
            getRowDataConsumo(r);

        const mes =
            data.slice(0, 7);

        if (!mes) {
            return;
        }

        mapa[mes] =
            (mapa[mes] || 0) +
            Number(
                r?.quantidade || 0
            );
    });

    return Object.entries(mapa)
        .sort(
            (a, b) =>
                a[0].localeCompare(b[0])
        )
        .map(([mes, y], i) => ({
            x: i,
            mes,
            y: Number(y) || 0
        }));
}

function quantile(sorted, q) {
    if (!Array.isArray(sorted) || !sorted.length) return 0;

    const pos = (sorted.length - 1) * q;
    const base = Math.floor(pos);
    const rest = pos - base;

    if (sorted[base + 1] !== undefined) {
        return sorted[base] + rest * (sorted[base + 1] - sorted[base]);
    }

    return sorted[base];
}

function capOutliersIQR(values) {
    if (!Array.isArray(values) || values.length < 4) return [...(values || [])];

    const sorted = [...values].sort((a, b) => a - b);
    const q1 = quantile(sorted, 0.25);
    const q3 = quantile(sorted, 0.75);
    const iqr = q3 - q1;
    const upper = q3 + 1.5 * iqr;

    return values.map(v => Math.min(Number(v) || 0, upper));
}

function linearRegression(points) {
    const n = Array.isArray(points) ? points.length : 0;
    if (n < 2) return null;

    const sumX = points.reduce((s, p) => s + Number(p.x || 0), 0);
    const sumY = points.reduce((s, p) => s + Number(p.y || 0), 0);
    const sumXY = points.reduce((s, p) => s + (Number(p.x || 0) * Number(p.y || 0)), 0);
    const sumXX = points.reduce((s, p) => s + (Number(p.x || 0) * Number(p.x || 0)), 0);

    const denom = n * sumXX - sumX * sumX;
    if (denom === 0) return null;

    const a = (n * sumXY - sumX * sumY) / denom;
    const b = (sumY - a * sumX) / n;

    const yMean = sumY / n;
    let ssRes = 0;
    let ssTot = 0;

    const predicted = points.map(p => {
        const yHat = a * Number(p.x || 0) + b;
        ssRes += Math.pow(Number(p.y || 0) - yHat, 2);
        ssTot += Math.pow(Number(p.y || 0) - yMean, 2);
        return yHat;
    });

    const r2 = ssTot === 0 ? 1 : 1 - (ssRes / ssTot);

    return { a, b, r2, predicted };
}

function calcEMA(values, period = 3) {
    if (!Array.isArray(values) || !values.length) return [];

    const alpha = 2 / (period + 1);
    const ema = [Number(values[0]) || 0];

    for (let i = 1; i < values.length; i++) {
        ema.push(alpha * (Number(values[i]) || 0) + (1 - alpha) * ema[i - 1]);
    }

    return ema;
}

function classificarConfiancaTendencia(r2, totalPontos = 0) {
    const valor = Number(r2 || 0);
    const n = Number(totalPontos || 0);
    const k = 1;

    let r2Ajustado = valor;
    if (n > k + 1) {
        r2Ajustado = 1 - ((1 - valor) * (n - 1) / (n - k - 1));
        r2Ajustado = Math.max(0, Math.min(1, r2Ajustado));
    }

    if (r2Ajustado >= 0.85) {
        return {
            texto: 'Alta confiabilidade',
            classe: 'success',
            explicacao: 'A tendência representa muito bem o histórico analisado.',
            r2Ajustado
        };
    }

    if (r2Ajustado >= 0.65) {
        return {
            texto: 'Boa confiabilidade',
            classe: 'success',
            explicacao: 'A tendência explica bem o comportamento do histórico.',
            r2Ajustado
        };
    }

    if (r2Ajustado >= 0.45) {
        return {
            texto: 'Confiabilidade moderada',
            classe: 'warn',
            explicacao: 'A tendência explica parte do histórico, mas ainda existe ruído relevante.',
            r2Ajustado
        };
    }

    return {
        texto: 'Baixa confiabilidade',
        classe: 'danger',
        explicacao: 'A tendência explica pouco o comportamento do histórico. Use com cautela.',
        r2Ajustado
    };
}

function classificarVolatilidade(serie = []) {
    const pontos = Array.isArray(serie) ? serie : [];

    const valores = pontos
        .map(p => {
            if (typeof p === 'number') return Number(p);
            if (p && p.y !== undefined) return Number(p.y);
            return NaN;
        })
        .filter(v => Number.isFinite(v) && v >= 0);

    if (valores.length < 2) {
        return {
            texto: 'Volatilidade indefinida',
            classe: 'neutral',
            cv: 0,
            cvFormatado: '0,0%',
            percentualSeguranca: 15,
            fatorSeguranca: 1.15,
            explicacao: 'Há poucos dados para medir a dispersão mensal com confiança.'
        };
    }

    const media = valores.reduce((s, v) => s + v, 0) / valores.length;

    if (media <= 0) {
        return {
            texto: 'Volatilidade indefinida',
            classe: 'neutral',
            cv: 0,
            cvFormatado: '0,0%',
            percentualSeguranca: 15,
            fatorSeguranca: 1.15,
            explicacao: 'A média do consumo é zero ou muito próxima de zero.'
        };
    }

    const variancia = valores.length > 1
        ? valores.reduce((s, v) => s + Math.pow(v - media, 2), 0) / (valores.length - 1)
        : 0;
    const dp = Math.sqrt(variancia);
    const cv = dp / media;
    const cvFormatado = `${(cv * 100).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`;

    if (cv >= 0.60) {
        return {
            texto: 'Alta volatilidade',
            classe: 'danger',
            cv,
            cvFormatado,
            percentualSeguranca: 35,
            fatorSeguranca: 1.35,
            explicacao: 'O consumo oscila bastante e exige margem maior de segurança.'
        };
    }

    if (cv >= 0.30) {
        return {
            texto: 'Volatilidade moderada',
            classe: 'warn',
            cv,
            cvFormatado,
            percentualSeguranca: 20,
            fatorSeguranca: 1.20,
            explicacao: 'Existe variação relevante entre os meses e o planeamento precisa de buffer intermediário.'
        };
    }

    return {
        texto: 'Baixa volatilidade',
        classe: 'success',
        cv,
        cvFormatado,
        percentualSeguranca: 10,
        fatorSeguranca: 1.10,
        explicacao: 'O consumo é estável e permite planeamento com menor folga.'
    };
}

function calcularPrevisaoConsumo({ serieTratada = [], reg = null, ema = [] }) {
    const ultimaEma = Array.isArray(ema) && ema.length ? Number(ema[ema.length - 1] || 0) : 0;
    const proximaTendencia = Array.isArray(reg?.predicted) && reg.predicted.length
        ? Number(reg.predicted[reg.predicted.length - 1] || 0) + Number(reg?.a || 0)
        : ultimaEma;

    const previsaoBase = Math.max(0, (ultimaEma * 0.6) + (proximaTendencia * 0.4));
    const mediaHistorica = Array.isArray(serieTratada) && serieTratada.length
        ? serieTratada.reduce((s, v) => s + Number((typeof v === 'number' ? v : v?.y) || 0), 0) / serieTratada.length
        : 0;

    return {
        previsaoBase,
        ultimaEma,
        proximaTendencia,
        mediaHistorica
    };
}

function escaparHtml(valor) {
    return String(valor ?? '')
        .replaceAll('&', '&amp;')
        .replaceAll('<', '&lt;')
        .replaceAll('>', '&gt;')
        .replaceAll('"', '&quot;')
        .replaceAll("'", '&#39;');
}

function montarTooltipPlanejamento({
    codigo,
    fabrica,
    previsao,
    vol,
    conf,
    mesesAnalisados,
    r2Bruto = 0
}) {
    const fab =
        fabrica ||
        'Todas as fábricas';

    const previsaoBase =
        Math.ceil(
            Number(
                previsao?.previsaoBase || 0
            )
        );

    const mediaHistorica =
        Number(
            previsao?.mediaHistorica || 0
        );

    const ultimaEma =
        Number(
            previsao?.ultimaEma || 0
        );

    const proximaTendencia =
        Number(
            previsao?.proximaTendencia || 0
        );

    const cvPercentual =
        Number(vol?.cv || 0) * 100;

    const r2Ajustado =
        Number(conf?.r2Ajustado);

    const usaR2Ajustado =
        Number.isFinite(r2Ajustado);

    const r2Valor =
        usaR2Ajustado
            ? r2Ajustado
            : Number(r2Bruto || 0);

    const r2BrutoValor =
        Number(r2Bruto || 0);

    const metodo =
        String(
            previsao?.metodo ||
            'Modelo estatístico'
        );

    const diagnostico =
        previsao?.diagnostico || {};

    const padrao =
        String(
            diagnostico?.padrao ||
            'indefinido'
        ).toLowerCase();

    const fatorFinal =
        Number(
            previsao?.forceFatorSeguranca ??
            vol?.fatorSeguranca ??
            1
        );

    const percentualSeguranca =
        Math.max(
            0,
            Math.round(
                (fatorFinal - 1) * 100
            )
        );

    const {
        estoqueMinimo,
        estoqueSeguranca,
        estoqueRecomendado
    } = calcularEstoques(
        previsaoBase,
        fatorFinal
    );

    let descricaoPadrao =
        'Não houve base suficiente para classificar o comportamento da demanda com alta segurança.';

    if (padrao === 'smooth') {
        descricaoPadrao =
            'Demanda regular, com recorrência alta e baixa dispersão relativa entre os meses.';
    } else if (
        padrao === 'erratic'
    ) {
        descricaoPadrao =
            'Demanda frequente, porém com oscilações mais fortes de volume entre os períodos.';
    } else if (
        padrao === 'intermittent'
    ) {
        descricaoPadrao =
            'Demanda espaçada, com meses sem consumo ou baixa frequência de ocorrência.';
    } else if (
        padrao === 'lumpy'
    ) {
        descricaoPadrao =
            'Demanda espaçada e também bastante irregular em volume, cenário de maior risco de planeamento.';
    }

    let descricaoMetodo =
        'O sistema combinou suavização recente com leitura de tendência histórica para projetar o próximo mês.';

    if (
        metodo.includes('Croston')
    ) {
        descricaoMetodo =
            'O sistema aplicou Croston/SBA, modelo mais adequado para séries intermitentes ou lumpy, separando frequência de ocorrência e tamanho médio da demanda.';
    } else if (
        metodo.includes(
            'EMA+Tendência'
        )
    ) {
        descricaoMetodo =
            'O sistema aplicou EMA 3M para capturar o padrão recente e regressão linear para medir a direção da série ao longo do tempo.';
    }

    return `
        <div class="consumo-help-tooltip-body">
            <div class="consumo-help-head">
                <div class="consumo-help-head-icon">
                    <i class="fas fa-circle-info"></i>
                </div>

                <div class="consumo-help-head-texts">
                    <div class="consumo-help-title">
                        Como esta previsão foi calculada
                    </div>

                    <div class="consumo-help-subtitle">
                        Leitura estatística resumida do histórico mensal do código selecionado.
                    </div>
                </div>
            </div>

            <div class="consumo-help-grid">
                <div class="consumo-help-card">
                    <span class="consumo-help-kicker">
                        Escopo
                    </span>

                    <div class="consumo-help-line">
                        <strong>Código:</strong>
                        ${escaparHtml(codigo)}
                    </div>

                    <div class="consumo-help-line">
                        <strong>Fábrica:</strong>
                        ${escaparHtml(fab)}
                    </div>

                    <div class="consumo-help-line">
                        <strong>Histórico utilizado:</strong>
                        todo o período disponível
                    </div>

                    <div class="consumo-help-line">
                        <strong>Pontos válidos:</strong>
                        ${Number(mesesAnalisados || 0)} meses
                    </div>

                    <div class="consumo-help-line">
                        <strong>Leitura temporal:</strong>
                        os registros são consolidados por mês antes da análise.
                    </div>
                </div>

                <div class="consumo-help-card">
                    <span class="consumo-help-kicker">
                        Leitura
                    </span>

                    <div class="consumo-help-line">
                        <strong>Confiabilidade:</strong>
                        ${escaparHtml(conf.texto)}
                    </div>

                    <div class="consumo-help-line">
                        <strong>Volatilidade:</strong>
                        ${escaparHtml(vol.texto)}
                    </div>

                    <div class="consumo-help-line">
                        <strong>Variação em torno da média:</strong>
                        ${cvPercentual.toFixed(1)}%
                    </div>

                    <div class="consumo-help-line">
                        <strong>Interpretação:</strong>
                        ${escaparHtml(
                            vol.explicacao ||
                            'A volatilidade mostra o quanto o consumo oscila em torno da média mensal.'
                        )}
                    </div>
                </div>

                <div class="consumo-help-card">
                    <span class="consumo-help-kicker">
                        Base numérica
                    </span>

                    <div class="consumo-help-line">
                        <strong>Média histórica:</strong>
                        ${mediaHistorica.toLocaleString(
                            'pt-BR',
                            {
                                maximumFractionDigits: 1
                            }
                        )}
                    </div>

                    <div class="consumo-help-line">
                        <strong>Última EMA:</strong>
                        ${ultimaEma.toLocaleString(
                            'pt-BR',
                            {
                                maximumFractionDigits: 1
                            }
                        )}
                    </div>

                    <div class="consumo-help-line">
                        <strong>Próx. tendência:</strong>
                        ${proximaTendencia.toLocaleString(
                            'pt-BR',
                            {
                                maximumFractionDigits: 1
                            }
                        )}
                    </div>

                    <div class="consumo-help-line">
                        <strong>Tratamento:</strong>
                        picos isolados passam por contenção por IQR antes da leitura de tendência.
                    </div>
                </div>

                <div class="consumo-help-card">
                    <span class="consumo-help-kicker">
                        Como ler o R²
                    </span>

                    <div class="consumo-help-line">
                        O <strong>R²</strong> mostra quanto do comportamento do consumo foi explicado pela tendência calculada.
                    </div>

                    <div class="consumo-help-line">
                        Quanto mais próximo de <strong>1,00</strong>, melhor a aderência da linha ao histórico.
                    </div>

                    <div class="consumo-help-line">
                        <strong>Faixa prática:</strong>
                        acima de 0,85 = muito forte; 0,65 a 0,85 = boa; 0,45 a 0,65 = moderada; abaixo de 0,45 = usar com cautela.
                    </div>

                    <div class="consumo-help-line">
                        <strong>Valor usado nesta leitura:</strong>
                        ${
                            usaR2Ajustado
                                ? `R² ajustado = ${r2Valor.toFixed(3)}`
                                : `R² bruto = ${r2BrutoValor.toFixed(3)}`
                        }.
                    </div>

                    ${
                        usaR2Ajustado
                            ? `
                                <div class="consumo-help-line">
                                    <strong>O que é o ajustado:</strong>
                                    ele corrige a leitura do R² considerando o tamanho da amostra, para reduzir excesso de otimismo em séries curtas ou menos robustas.
                                </div>

                                <div class="consumo-help-line">
                                    <strong>Por que o tooltip usa o ajustado:</strong>
                                    este bloco explica a qualidade estatística da previsão; por isso ele prioriza a métrica mais conservadora para interpretação técnica.
                                </div>

                                <div class="consumo-help-line">
                                    <strong>Por que pode diferir do cabeçalho:</strong>
                                    no cabeçalho o R² aparece de forma mais executiva e resumida, enquanto aqui no tooltip mostramos o valor ajustado para uma leitura metodológica mais prudente; o R² bruto observado foi ${r2BrutoValor.toFixed(3)}.
                                </div>
                            `
                            : `
                                <div class="consumo-help-line">
                                    <strong>Observação:</strong>
                                    nesta leitura não houve R² ajustado disponível, então a interpretação foi feita com base no R² bruto.
                                </div>
                            `
                    }
                </div>

                <div class="consumo-help-card">
                    <span class="consumo-help-kicker">
                        Padrão da demanda
                    </span>

                    <div class="consumo-help-line">
                        <strong>Classificação:</strong>
                        ${escaparHtml(
                            (
                                padrao ||
                                'indefinido'
                            ).toUpperCase()
                        )}
                    </div>

                    <div class="consumo-help-line">
                        ${escaparHtml(
                            descricaoPadrao
                        )}
                    </div>

                    <div class="consumo-help-line">
                        <strong>Intervalo médio entre ocorrências:</strong>
                        ${diagnostico?.p ?? '—'}
                    </div>

                    <div class="consumo-help-line">
                        <strong>CV² da demanda positiva:</strong>
                        ${diagnostico?.cv2 ?? '—'}
                    </div>
                </div>

                <div class="consumo-help-card">
                    <span class="consumo-help-kicker">
                        Método e margem
                    </span>

                    <div class="consumo-help-line">
                        <strong>Método aplicado:</strong>
                        ${escaparHtml(metodo)}
                    </div>

                    <div class="consumo-help-line">
                        ${escaparHtml(
                            descricaoMetodo
                        )}
                    </div>

                    <div class="consumo-help-line">
                        <strong>Fator de segurança:</strong>
                        ${fatorFinal.toFixed(2)}×
                    </div>

                    <div class="consumo-help-line">
                        <strong>Margem adicional:</strong>
                        ${percentualSeguranca}%
                    </div>
                </div>

                <div class="consumo-help-card">
                    <span class="consumo-help-kicker">
                        Formação do estoque
                    </span>

                    <div class="consumo-help-line">
                        <strong>Estoque mínimo:</strong>
                        ${estoqueMinimo.toLocaleString('pt-BR')}
                    </div>

                    <div class="consumo-help-line">
                        <strong>Estoque de segurança:</strong>
                        ${estoqueSeguranca.toLocaleString('pt-BR')}
                    </div>

                    <div class="consumo-help-line">
                        <strong>Estoque recomendado:</strong>
                        ${estoqueRecomendado.toLocaleString('pt-BR')}
                    </div>

                    <div class="consumo-help-line">
                        O recomendado já incorpora a proteção estatística para reduzir risco de falta.
                    </div>
                </div>

                <div class="consumo-help-card">
                    <span class="consumo-help-kicker">
                        Leitura prática
                    </span>

                    <div class="consumo-help-line">
                        A <strong>previsão base</strong> representa o consumo esperado do próximo mês.
                    </div>

                    <div class="consumo-help-line">
                        O <strong>estoque de segurança</strong> é a folga adicional aplicada conforme a volatilidade e o padrão da demanda.
                    </div>

                    <div class="consumo-help-line">
                        O <strong>estoque recomendado</strong> é o valor final para apoio ao planeamento operacional.
                    </div>
                </div>
            </div>

            <div class="consumo-help-highlight">
                <strong>
                    Previsão base do próximo mês:
                </strong>

                <span>
                    ${previsaoBase.toLocaleString('pt-BR')} chapas
                </span>
            </div>

            <div class="consumo-help-foot">
                Método: ${escaparHtml(metodo)} •
                Padrão: ${escaparHtml(
                    (
                        padrao ||
                        'indefinido'
                    ).toUpperCase()
                )} •
                Fator de segurança: ${fatorFinal.toFixed(2)}× •
                Estoque recomendado: ${estoqueRecomendado.toLocaleString('pt-BR')} chapas.
                Se a confiabilidade estiver baixa, use esta previsão como referência inicial e complemente com lead time, contexto operacional e revisão do PCP.
            </div>
        </div>
    `;
}

/**
 * Classifica o padrão de demanda da série (Syntetos-Boylan 2005).
 * p  = intervalo médio entre períodos com demanda > 0
 * cv2 = CV² da quantidade nos períodos com demanda
 */
function classificarPadraoDemanda(serie = []) {
    const pontos = serie.filter(p => (p?.y ?? p) > 0);
    const n = serie.length;

    if (n < 3 || pontos.length === 0) {
        return { padrao: 'indefinido', p: null, cv2: null };
    }

    const p = n / pontos.length;

    const qtds = pontos.map(pt => Number(pt?.y ?? pt) || 0);
    const media = qtds.reduce((s, v) => s + v, 0) / qtds.length;
    const dp = qtds.length > 1
        ? Math.sqrt(qtds.reduce((s, v) => s + Math.pow(v - media, 2), 0) / (qtds.length - 1))
        : 0;
    const cv2 = media > 0 ? Math.pow(dp / media, 2) : 0;

    let padrao;
    if (p < 1.32 && cv2 < 0.49) padrao = 'smooth';
    else if (p < 1.32 && cv2 >= 0.49) padrao = 'erratic';
    else if (p >= 1.32 && cv2 < 0.49) padrao = 'intermittent';
    else padrao = 'lumpy';

    return { padrao, p: +p.toFixed(2), cv2: +cv2.toFixed(3) };
}

/**
 * Método de Croston simplificado para demanda intermittent/lumpy.
 * Suaviza separadamente: frequência de ocorrência e tamanho da demanda.
 */
function croston(serie = [], alpha = 0.15) {
    const valores = serie.map(p => Number(p?.y ?? p) || 0);
    if (valores.length < 2) return { previsao: 0, intervalo: null };

    let q = null;
    let a = null;
    let t = 0;

    for (const v of valores) {
        t++;
        if (v > 0) {
            if (q === null) {
                q = v;
                a = t;
            } else {
                q = alpha * v + (1 - alpha) * q;
                a = alpha * t + (1 - alpha) * a;
            }
            t = 0;
        }
    }

    if (q === null || !a) return { previsao: 0, intervalo: null };

    const previsao = Math.max(0, (1 - alpha / 2) * (q / a));
    return { previsao, intervalo: a };
}

/**
 * Roteador de modelos: escolhe EMA+regressão ou Croston
 * conforme o padrão classificado da série.
 */
function calcularPrevisaoAdaptativa({ serie, reg, ema, conf }) {
    const diagnostico = classificarPadraoDemanda(serie);

    if (diagnostico.padrao === 'intermittent' || diagnostico.padrao === 'lumpy') {
        const { previsao } = croston(serie, 0.15);
        return {
            previsaoBase: previsao,
            ultimaEma: Array.isArray(ema) && ema.length ? Number(ema[ema.length - 1] || 0) : 0,
            proximaTendencia: Array.isArray(reg?.predicted) && reg.predicted.length
                ? Number(reg.predicted[reg.predicted.length - 1] || 0) + Number(reg?.a || 0)
                : 0,
            mediaHistorica: Array.isArray(serie) && serie.length
                ? serie.reduce((s, p) => s + Number(p?.y || 0), 0) / serie.length
                : 0,
            metodo: diagnostico.padrao === 'lumpy' ? 'Croston/SBA (demanda lumpy)' : 'Croston/SBA',
            diagnostico,
            forceFatorSeguranca: diagnostico.padrao === 'lumpy' ? 1.50 : null
        };
    }

    const ultimaEma = Array.isArray(ema) && ema.length
        ? Math.max(0, Number(ema[ema.length - 1]) || 0) : 0;
    const proximaTendencia = Array.isArray(reg?.predicted) && reg.predicted.length
        ? Math.max(0, Number(reg.predicted[reg.predicted.length - 1] || 0) + Number(reg?.a || 0))
        : ultimaEma;

    const r2Efetivo = Math.max(0, Math.min(1, Number(conf?.r2Ajustado ?? reg?.r2 ?? 0)));
    const pesoTendencia = Math.min(0.70, Math.max(0.20, r2Efetivo));
    const previsaoBase = Math.max(0, ultimaEma * (1 - pesoTendencia) + proximaTendencia * pesoTendencia);
    const mediaHistorica = Array.isArray(serie) && serie.length
        ? serie.reduce((s, p) => s + Number(p?.y || 0), 0) / serie.length
        : 0;

    return {
        previsaoBase,
        ultimaEma,
        proximaTendencia,
        mediaHistorica,
        metodo: diagnostico.padrao === 'erratic' ? 'EMA+Tendência (erratic)' : 'EMA+Tendência',
        diagnostico,
        forceFatorSeguranca: null
    };
}

/**
 * Calcula estoques com arredondamento único.
 */
function calcularEstoques(previsaoBase, fatorSeguranca) {
    const base = Math.max(0, Number(previsaoBase) || 0);
    const fator = Math.max(1, Number(fatorSeguranca) || 1);

    const estoqueMinimo = Math.ceil(base);
    const estoqueRecomendado = Math.ceil(base * fator);
    const estoqueSeguranca = Math.max(0, estoqueRecomendado - estoqueMinimo);

    return { estoqueMinimo, estoqueSeguranca, estoqueRecomendado };
}

function atualizarMetaTendencia({
    r2 = 0,
    slope = 0,
    pontos = [],
    reg = null,
    ema = [],
    codigo = '',
    fabrica = ''
}) {
    const meta =
        document.getElementById(
            'consumo-tendencia-meta'
        );

    const sugestao =
        document.getElementById(
            'consumo-tendencia-sugestao'
        );

    if (!meta) {
        return;
    }

    const serie =
        Array.isArray(pontos)
            ? pontos
            : [];

    const totalPontos =
        serie.length;

    const fabricaFormatada =
        fabrica
            ? formatarNomeFabrica(
                fabrica
            )
            : '';

    const vol =
        classificarVolatilidade(
            serie
        );

    const conf =
        classificarConfiancaTendencia(
            r2,
            totalPontos
        );

    const prev =
        calcularPrevisaoAdaptativa({
            serie,
            reg,
            ema,
            conf
        });

    const fatorFinal =
        prev.forceFatorSeguranca ??
        vol.fatorSeguranca;

    const {
        estoqueMinimo,
        estoqueSeguranca,
        estoqueRecomendado
    } = calcularEstoques(
        prev.previsaoBase,
        fatorFinal
    );

    let direcao = 'Estável';
    let direcaoClasse = 'neutral';
    let direcaoIcone = 'fa-minus';

    if (
        Number(slope || 0) > 0.15
    ) {
        direcao =
            'Tendência de alta';

        direcaoClasse =
            'danger';

        direcaoIcone =
            'fa-arrow-trend-up';
    } else if (
        Number(slope || 0) < -0.15
    ) {
        direcao =
            'Tendência de queda';

        direcaoClasse =
            'success';

        direcaoIcone =
            'fa-arrow-trend-down';
    }

    const tooltipHtml =
        montarTooltipPlanejamento({
            codigo,
            fabrica:
                fabricaFormatada,
            previsao: prev,
            vol,
            conf,
            mesesAnalisados:
                totalPontos,
            r2Bruto:
                Number(r2 || 0)
        });

    const cvTexto =
        vol.cv !== null
            ? `${vol.texto} <small style="opacity:.72;font-size:.78em">(variação ~ ${vol.cvFormatado} da média)</small>`
            : vol.texto;

    const r2Texto =
        `R² = ${Number(
            r2 || 0
        ).toFixed(3)}`;

    meta.innerHTML = `
        <div class="consumo-meta-top">
            <div class="consumo-meta-kpi consumo-meta-kpi-primary-soft">
                <span class="consumo-meta-label">
                    Previsão próximo mês
                </span>

                <strong class="consumo-meta-value">
                    ${estoqueMinimo.toLocaleString('pt-BR')}
                </strong>

                <small class="consumo-meta-sub">
                    base prevista
                </small>
            </div>

            <div class="consumo-meta-kpi consumo-meta-kpi-warn">
                <span class="consumo-meta-label">
                    Estoque de segurança
                </span>

                <strong class="consumo-meta-value">
                    ${estoqueSeguranca.toLocaleString('pt-BR')}
                </strong>

                <small class="consumo-meta-sub">
                    buffer de risco
                </small>
            </div>

            <div class="consumo-meta-kpi consumo-meta-kpi-primary">
                <span class="consumo-meta-label">
                    Estoque recomendado
                </span>

                <strong class="consumo-meta-value">
                    ${estoqueRecomendado.toLocaleString('pt-BR')}
                </strong>

                <small class="consumo-meta-sub">
                    para evitar falta
                </small>
            </div>
        </div>

        <div class="consumo-meta-badges">
            <span class="consumo-trend-badge ${conf.classe}">
                <i class="fas fa-shield-halved"></i>
                ${conf.texto}
            </span>

            <span class="consumo-trend-badge ${vol.classe}">
                <i class="fas fa-wave-square"></i>
                ${cvTexto}
            </span>

            <span class="consumo-trend-badge ${direcaoClasse}">
                <i class="fas ${direcaoIcone}"></i>
                ${direcao}
            </span>

            <span class="consumo-trend-badge neutral">
                <i class="fas fa-box-open"></i>
                Margem de segurança:
                ${Math.round(
                    (fatorFinal - 1) * 100
                )}%
            </span>

            <span class="consumo-trend-badge neutral">
                <i class="fas fa-calendar"></i>
                ${totalPontos} meses analisados
            </span>

            <span class="consumo-trend-badge neutral">
                <i class="fas fa-chart-line"></i>
                ${r2Texto}
            </span>

            <div class="consumo-help-wrap">
                <button
                    type="button"
                    class="consumo-help-btn"
                    aria-label="Entender cálculo da previsão"
                >
                    <i class="fas fa-circle-info"></i>
                </button>

                <div class="consumo-help-tooltip">
                    ${tooltipHtml}
                </div>
            </div>
        </div>
    `;

    if (sugestao) {
        sugestao.innerHTML = `
            <div class="consumo-sugestao-box">
                <div class="consumo-sugestao-icon">
                    <i class="fas fa-boxes-stacked"></i>
                </div>

                <div class="consumo-sugestao-texts">
                    <div class="consumo-sugestao-title">
                        Sugestão de planeamento
                    </div>

                    <div class="consumo-sugestao-desc">
                        Para o próximo mês, considere manter
                        <strong>
                            ${estoqueRecomendado.toLocaleString('pt-BR')}
                        </strong>
                        chapas do código
                        <strong>
                            ${escaparHtml(
                                codigo || '-'
                            )}
                        </strong>

                        ${
                            fabricaFormatada
                                ? `na fábrica <strong>${escaparHtml(fabricaFormatada)}</strong>`
                                : 'no consolidado geral'
                        }.

                        <span
                            style="
                                display:block;
                                margin-top:5px;
                                font-size:.78em;
                                color:#64748b
                            "
                        >
                            Base:
                            ${estoqueMinimo.toLocaleString('pt-BR')}
                            + segurança:
                            ${estoqueSeguranca.toLocaleString('pt-BR')}
                            &nbsp;·&nbsp;
                            fator
                            ${fatorFinal.toFixed(2)}×
                            &nbsp;·&nbsp;
                            ${vol.cvFormatado ?? '—'}
                        </span>
                    </div>
                </div>
            </div>
        `;

        sugestao.style.display =
            'block';
    }

    meta.style.display =
        'block';
}

function renderizarTendenciaRecorrente() {
    const abaConsumo =
        document.getElementById(
            'aba-consumo'
        );

    const canvas =
        document.getElementById(
            'graficoConsumoTendencia'
        );

    const empty =
        document.getElementById(
            'consumo-tendencia-empty'
        );

    const wrap =
        document.getElementById(
            'consumo-tendencia-wrap'
        );

    const meta =
        document.getElementById(
            'consumo-tendencia-meta'
        );

    const sugestao =
        document.getElementById(
            'consumo-tendencia-sugestao'
        );

    if (
        !canvas ||
        !wrap
    ) {
        return;
    }

    if (
        abaConsumo &&
        !abaConsumo.classList.contains(
            'show'
        )
    ) {
        return;
    }

    const renderToken =
        ++tendenciaRecorrenteRenderToken;

    setTrendLoading(true);

    requestAnimationFrame(() => {
        if (
            renderToken !==
            tendenciaRecorrenteRenderToken
        ) {
            return;
        }

        if (
            !document.body.contains(
                canvas
            )
        ) {
            return;
        }

        const dadosBase =
            filtrarBaseTendencia();

        const fabricaSelecionada =
            obterFabricaAtivaTendencia();

        const codigo =
            obterCodigoAtivoTendencia();

        if (empty) {
            empty.style.display =
                'none';
        }

        if (wrap) {
            wrap.style.display =
                'none';
        }

        if (meta) {
            meta.style.display =
                'none';
        }

        if (sugestao) {
            sugestao.style.display =
                'none';
        }

        if (!codigo) {
            destruirGraficoTendencia();
            setTrendLoading(false);

            if (empty) {
                empty.style.display =
                    'block';
            }

            return;
        }

        const serie =
            buildMonthlySeries(
                dadosBase,
                codigo
            );

        if (
            !Array.isArray(serie) ||
            serie.length < 3
        ) {
            destruirGraficoTendencia();
            setTrendLoading(false);

            if (empty) {
                empty.style.display =
                    'block';
            }

            return;
        }

        const reais =
            serie.map(
                p =>
                    Number(p.y) || 0
            );

        const reaisTratados =
            capOutliersIQR(reais);

        const pontosTratados =
            serie.map((p, i) => ({
                ...p,
                y:
                    Number(
                        reaisTratados[i]
                    ) || 0
            }));

        const reg =
            linearRegression(
                pontosTratados
            );

        const ema =
            calcEMA(
                reaisTratados,
                3
            );

        atualizarMetaTendencia({
            r2:
                Number(
                    reg?.r2 || 0
                ),
            slope:
                Number(
                    reg?.a || 0
                ),
            pontos:
                pontosTratados,
            reg,
            ema,
            codigo,
            fabrica:
                fabricaSelecionada
        });

        destruirGraficoTendencia();

        const ctx =
            canvas.getContext('2d');

        if (!ctx) {
            setTrendLoading(false);

            if (empty) {
                empty.style.display =
                    'block';
            }

            return;
        }

        wrap.style.display =
            'block';

        wrap.style.visibility =
            'visible';

        wrap.style.opacity =
            '1';

        canvas.style.display =
            'block';

        graficoConsumoTendencia =
            new Chart(ctx, {
                type: 'line',

                data: {
                    labels:
                        serie.map(p => {
                            const [
                                ano,
                                mes
                            ] = String(
                                p.mes || ''
                            ).split('-');

                            return (
                                ano &&
                                mes
                            )
                                ? `${mes}/${ano.slice(2)}`
                                : '';
                        }),

                    datasets: [
                        {
                            label:
                                'Histórico real tratado',

                            data:
                                reaisTratados,

                            borderColor:
                                '#dc2626',

                            backgroundColor:
                                'rgba(220,38,38,0.10)',

                            borderWidth:
                                2.5,

                            pointRadius:
                                3,

                            pointHoverRadius:
                                5,

                            tension:
                                0.25,

                            fill:
                                false
                        },
                        {
                            label:
                                'Tendência linear',

                            data:
                                Array.isArray(
                                    reg?.predicted
                                )
                                    ? reg.predicted
                                    : [],

                            borderColor:
                                '#2563eb',

                            backgroundColor:
                                'rgba(37,99,235,0.08)',

                            borderWidth:
                                2,

                            borderDash:
                                [7, 6],

                            pointRadius:
                                0,

                            pointHoverRadius:
                                4,

                            tension:
                                0,

                            fill:
                                false
                        },
                        {
                            label:
                                'Padrão suavizado (EMA 3M)',

                            data:
                                Array.isArray(
                                    ema
                                )
                                    ? ema
                                    : [],

                            borderColor:
                                '#16a34a',

                            backgroundColor:
                                'rgba(22,163,74,0.08)',

                            borderWidth:
                                2,

                            pointRadius:
                                0,

                            pointHoverRadius:
                                4,

                            tension:
                                0.35,

                            fill:
                                false
                        }
                    ]
                },

                options: {
                    responsive:
                        true,

                    maintainAspectRatio:
                        false,

                    animation:
                        false,

                    interaction: {
                        mode:
                            'index',

                        intersect:
                            false
                    },

                    plugins: {
                        legend: {
                            display:
                                true,

                            position:
                                'bottom',

                            labels: {
                                usePointStyle:
                                    true,

                                boxWidth:
                                    8,

                                color:
                                    '#475569',

                                font: {
                                    size:
                                        12,

                                    weight:
                                        '600'
                                }
                            }
                        },

                        tooltip: {
                            mode:
                                'index',

                            intersect:
                                false,

                            backgroundColor:
                                '#0f172a',

                            titleColor:
                                '#fff',

                            bodyColor:
                                '#e2e8f0',

                            borderColor:
                                'rgba(255,255,255,0.08)',

                            borderWidth:
                                1,

                            padding:
                                12,

                            callbacks: {
                                label(context) {
                                    const valor =
                                        Number(
                                            context.raw
                                        ) || 0;

                                    return (
                                        `${context.dataset.label}: ` +
                                        `${valor.toLocaleString('pt-BR')}`
                                    );
                                },

                                afterBody(items) {
                                    const conf =
                                        classificarConfiancaTendencia(
                                            Number(
                                                reg?.r2
                                            ) || 0,
                                            pontosTratados.length
                                        );

                                    const temTendencia =
                                        items.some(
                                            i =>
                                                String(
                                                    i?.dataset?.label ||
                                                    ''
                                                ).includes(
                                                    'Tendência'
                                                )
                                        );

                                    if (
                                        temTendencia
                                    ) {
                                        return [
                                            `R²: ${(
                                                Number(
                                                    reg?.r2
                                                ) || 0
                                            ).toFixed(3)}`,
                                            conf?.texto ||
                                            ''
                                        ].filter(
                                            Boolean
                                        );
                                    }

                                    return [];
                                }
                            }
                        }
                    },

                    scales: {
                        x: {
                            grid: {
                                color:
                                    'rgba(148,163,184,0.12)'
                            },

                            ticks: {
                                color:
                                    '#64748b',

                                maxRotation:
                                    0,

                                autoSkip:
                                    true,

                                maxTicksLimit:
                                    12
                            }
                        },

                        y: {
                            beginAtZero:
                                true,

                            grid: {
                                color:
                                    'rgba(148,163,184,0.12)'
                            },

                            ticks: {
                                color:
                                    '#64748b',

                                callback(value) {
                                    return Number(
                                        value
                                    ).toLocaleString(
                                        'pt-BR'
                                    );
                                }
                            },

                            title: {
                                display:
                                    true,

                                text:
                                    'Volume de Consumo'
                            }
                        }
                    }
                }
            });

        setTrendLoading(false);

        if (empty) {
            empty.style.display =
                'none';
        }

        if (meta) {
            meta.style.display =
                'block';
        }

        if (wrap) {
            wrap.style.display =
                'block';
        }

        requestAnimationFrame(
            () => {
                if (
                    graficoConsumoTendencia
                ) {
                    graficoConsumoTendencia
                        .resize();
                }
            }
        );
    });
}

function sincronizarCodigoTendencia({ preferirAtual = true, fecharDropdown = false } = {}) {
    const input = getFiltroTendenciaCodigo();
    if (!input) return '';

    const atual = String(input.value || '').trim().toUpperCase();
    const opcoes = getOpcoesTendenciaCodigo();
    const codigos = opcoes.map(item => item.codigo);

    let proximoValor = '';

    if (preferirAtual && atual && codigos.includes(atual)) {
        proximoValor = atual;
    } else if (codigos.length) {
        proximoValor = codigos[0];
    }

    input.value = proximoValor;
    atualizarLabelFiltroTendenciaCodigo();
    renderListaTendenciaCodigos(getBuscaTendenciaCodigo()?.value || '');

    if (fecharDropdown) {
        fecharFiltroTendenciaCodigo();
    }

    return proximoValor;
}

function atualizarTendenciaPorMudancaDeFabrica() {
    if (tendenciaRecorrenteAtualizando) return;

    tendenciaRecorrenteAtualizando = true;

    try {
        const inputCodigo = getFiltroTendenciaCodigo();
        if (inputCodigo) {
            inputCodigo.value = '';
        }

        sincronizarCodigoTendencia({
            preferirAtual: false,
            fecharDropdown: true
        });

        renderizarTendenciaRecorrente();
    } finally {
        tendenciaRecorrenteAtualizando = false;
    }
}

function initCardTendenciaRecorrente(
    force = false
) {
    const fabrica =
        getFiltroTendenciaFabrica();

    const codigo =
        getFiltroTendenciaCodigo();

    if (
        !fabrica ||
        !codigo
    ) {
        console.warn(
            '[TENDENCIA] Filtros não encontrados.'
        );

        return;
    }

    if (force) {
        [
            fabrica,
            codigo
        ].forEach(el => {
            if (!el) {
                return;
            }

            const clone =
                el.cloneNode(true);

            el.parentNode.replaceChild(
                clone,
                el
            );
        });
    }

    const fabricaAtual =
        getFiltroTendenciaFabrica();

    const codigoAtual =
        getFiltroTendenciaCodigo();

    popularFiltroFabricaTendencia();

    sincronizarCodigoTendencia({
        preferirAtual: true,
        fecharDropdown: false
    });

    if (
        !fabricaAtual.dataset
            .boundTrendFactory
    ) {
        fabricaAtual.addEventListener(
            'change',
            () => {
                atualizarTendenciaPorMudancaDeFabrica();
            }
        );

        fabricaAtual.dataset
            .boundTrendFactory = '1';
    }

    if (
        !codigoAtual.dataset
            .boundTrendCode
    ) {
        codigoAtual.addEventListener(
            'change',
            () => {
                renderizarTendenciaRecorrente();
            }
        );

        codigoAtual.dataset
            .boundTrendCode = '1';
    }

    tendenciaRecorrenteInit =
        true;

    requestAnimationFrame(() => {
        requestAnimationFrame(() => {
            renderizarTendenciaRecorrente();
        });
    });
}

function getDropdownTendenciaCodigo() {
    return document.getElementById('ms-tend-dropdown');
}

function getTriggerTendenciaCodigo() {
    return document.getElementById('ms-tend-trigger');
}

function getLabelTendenciaCodigo() {
    return document.getElementById('ms-tend-label');
}

function getArrowTendenciaCodigo() {
    return document.getElementById('ms-tend-arrow');
}

function getListaTendenciaCodigo() {
    return document.getElementById('ms-tend-lista');
}

function getBuscaTendenciaCodigo() {
    return document.getElementById('ms-tend-busca');
}

function getContadorTendenciaCodigo() {
    return document.getElementById('ms-tend-contador');
}

function getOpcoesTendenciaCodigo() {
    const dados = filtrarBaseTendencia();
    const mapa = {};

    dados.forEach(r => {
        const codigo = getRowCodigoConsumo(r);
        if (!codigo) return;

        if (!mapa[codigo]) {
            mapa[codigo] = {
                codigo,
                pedidos: 0,
                quantidade: 0
            };
        }

        mapa[codigo].pedidos += 1;
        mapa[codigo].quantidade += Number(r?.quantidade || 0);
    });

    return Object.values(mapa).sort((a, b) => {
        if (b.quantidade !== a.quantidade) return b.quantidade - a.quantidade;
        if (b.pedidos !== a.pedidos) return b.pedidos - a.pedidos;
        return a.codigo.localeCompare(b.codigo, 'pt-BR');
    });
}

function atualizarLabelFiltroTendenciaCodigo() {
    const input = getFiltroTendenciaCodigo();
    const trigger = getTriggerTendenciaCodigo();
    const label = getLabelTendenciaCodigo();

    if (!input || !trigger || !label) return;

    const codigo = String(input.value || '').trim().toUpperCase();

    if (codigo) {
        label.textContent = codigo;
        trigger.classList.add('ms-ativo');
    } else {
        label.textContent = 'Selecione uma chapa...';
        trigger.classList.remove('ms-ativo');
    }
}

function renderListaTendenciaCodigos(filtroTexto = '') {
    const lista = getListaTendenciaCodigo();
    const contador = getContadorTendenciaCodigo();
    const input = getFiltroTendenciaCodigo();
    if (!lista || !input) return;

    const termo = String(filtroTexto || '').trim().toUpperCase();
    const atual = String(input.value || '').trim().toUpperCase();

    const opcoes = getOpcoesTendenciaCodigo().filter(item => {
        if (!termo) return true;
        return item.codigo.includes(termo);
    });

    lista.innerHTML = '';

    if (!opcoes.length) {
        lista.innerHTML = `
            <div style="padding:16px 14px; color:#94a3b8; font-size:0.82rem; text-align:center;">
                Nenhum código encontrado.
            </div>
        `;
        if (contador) contador.textContent = '0 opções';
        return;
    }

    opcoes.forEach(item => {
        const row = document.createElement('div');
        row.className = `ms-tend-item${item.codigo === atual ? ' is-active' : ''}`;
        row.innerHTML = `
            <div class="ms-tend-item-check">
                <i class="fas fa-check"></i>
            </div>
            <div class="ms-tend-item-main">
                <span class="ms-tend-item-codigo">${item.codigo}</span>
                <span class="ms-tend-item-meta">
                    <span><strong>${item.pedidos}x</strong></span>
                    <span>·</span>
                    <span><strong>${Number(item.quantidade || 0).toLocaleString('pt-BR')}</strong> un.</span>
                </span>
            </div>
        `;

        row.addEventListener('click', () => {
            input.value = item.codigo;
            atualizarLabelFiltroTendenciaCodigo();
            renderListaTendenciaCodigos(getBuscaTendenciaCodigo()?.value || '');
            fecharFiltroTendenciaCodigo();
            renderizarTendenciaRecorrente();
        });

        lista.appendChild(row);
    });

    if (contador) {
        contador.textContent = `${opcoes.length} opções`;
    }
}

function filtrarListaTendenciaCodigos(valor = '') {
    renderListaTendenciaCodigos(valor);
}

function posicionarDropdownTendenciaCodigo() {
    const dd = getDropdownTendenciaCodigo();
    const trigger = getTriggerTendenciaCodigo();
    const arrow = getArrowTendenciaCodigo();
    if (!dd || !trigger) return;

    if (dd.parentElement !== document.body) {
        document.body.appendChild(dd);
    }

    const rect = trigger.getBoundingClientRect();
    dd.style.position = 'fixed';
    dd.style.top = `${rect.bottom + 6}px`;
    dd.style.left = `${rect.left}px`;
    dd.style.width = `${Math.max(rect.width, 320)}px`;
    dd.style.zIndex = '2147483647';
    dd.style.display = 'block';

    if (arrow) arrow.style.transform = 'rotate(180deg)';
}

function fecharFiltroTendenciaCodigo() {
    const dd = getDropdownTendenciaCodigo();
    const arrow = getArrowTendenciaCodigo();
    if (dd) dd.style.display = 'none';
    if (arrow) arrow.style.transform = '';
}

function toggleFiltroTendenciaCodigo(event) {
    if (event) event.stopPropagation();

    const dd = getDropdownTendenciaCodigo();
    if (!dd) return;

    const aberto = dd.style.display === 'block';

    if (aberto) {
        fecharFiltroTendenciaCodigo();
        return;
    }

    renderListaTendenciaCodigos();
    posicionarDropdownTendenciaCodigo();

    const busca = getBuscaTendenciaCodigo();
    if (busca) {
        busca.value = '';
        busca.focus();
    }
}

function selecionarCodigoTendenciaPrimeiro() {
    sincronizarCodigoTendencia({
        preferirAtual: false,
        fecharDropdown: true
    });
    renderizarTendenciaRecorrente();
}

function limparCodigoTendencia() {
    const input = getFiltroTendenciaCodigo();
    if (!input) return;

    input.value = '';
    atualizarLabelFiltroTendenciaCodigo();
    renderListaTendenciaCodigos(getBuscaTendenciaCodigo()?.value || '');
    fecharFiltroTendenciaCodigo();
    renderizarTendenciaRecorrente();
}

function limparFiltrosTendencia() {
    const fabrica =
        getFiltroTendenciaFabrica();

    const codigo =
        getFiltroTendenciaCodigo();

    const busca =
        getBuscaTendenciaCodigo();

    if (fabrica) {
        fabrica.value = '';
    }

    if (busca) {
        busca.value = '';
    }

    if (codigo) {
        codigo.value = '';
    }

    popularFiltroFabricaTendencia();

    sincronizarCodigoTendencia({
        preferirAtual: false,
        fecharDropdown: true
    });

    renderizarTendenciaRecorrente();
}

document.addEventListener('click', function (e) {
    const dd = getDropdownTendenciaCodigo();
    const trigger = getTriggerTendenciaCodigo();
    if (!dd || dd.style.display !== 'block') return;

    if (!dd.contains(e.target) && !trigger?.contains(e.target)) {
        fecharFiltroTendenciaCodigo();
    }
});

document.addEventListener('scroll', function (e) {
    const dd = getDropdownTendenciaCodigo();
    if (!dd || dd.style.display !== 'block') return;

    if (dd.contains(e.target)) return;
    fecharFiltroTendenciaCodigo();
}, true);

window.addEventListener('resize', function () {
    const dd = getDropdownTendenciaCodigo();
    if (dd && dd.style.display === 'block') {
        posicionarDropdownTendenciaCodigo();
    }
});

let loadingOverlayContador = 0;

function mostrarLoadingOverlay(
    titulo = 'Processando...',
    texto = 'Aguarde a conclusão da operação.'
) {
    const overlay = document.getElementById('loadingOverlay');

    if (!overlay) return;

    const tituloEl = overlay.querySelector('.loading-title');
    const textoEl = overlay.querySelector('.loading-text');

    if (tituloEl) {
        tituloEl.textContent = titulo;
    }

    if (textoEl) {
        textoEl.textContent = texto;
    }

    loadingOverlayContador += 1;
    overlay.classList.add('ativo');
    overlay.setAttribute('aria-hidden', 'false');
    document.body.classList.add('loading-lock');
}

function esconderLoadingOverlay() {
    const overlay = document.getElementById('loadingOverlay');

    if (!overlay) return;

    loadingOverlayContador = Math.max(0, loadingOverlayContador - 1);

    if (loadingOverlayContador > 0) {
        return;
    }

    overlay.classList.remove('ativo');
    overlay.setAttribute('aria-hidden', 'true');
    document.body.classList.remove('loading-lock');
}


// ===== INICIALIZACAO PUBLICA SEM LOGIN =====
document.addEventListener('DOMContentLoaded', () => {
    setTimeout(async () => {
        if (obterTokenLocal()) return;

        try {
            await carregarDados();

            if (
                typeof inicializarConsumo === 'function'
            ) {
                await inicializarConsumo();
            }
        } catch (error) {
            console.error(
                'Erro ao carregar dados públicos:',
                error
            );
        }
    }, 100);
});

function obterHtmlLimpoMensagemResultado(mensagem) {
  return String(mensagem || '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .split('\n')
    .map(s => s.trim())
    .filter(Boolean);
}

function criarLinhaModalResultado(rotulo, valor) {
  return `<div class="resultado-modal-chip"><span>${rotulo}</span><span>${valor}</span></div>`;
}

function fecharResultadoModal() {
  const modal = document.getElementById('resultado-modal');
  if (!modal) return;
  modal.classList.remove('show');
  modal.setAttribute('aria-hidden', 'true');
}

function abrirResultadoModal({ tipo, titulo, mensagem, dadosChapa }) {
  const modal = document.getElementById('resultado-modal');
  if (!modal) return;

  const icon = document.getElementById('resultadoModalIcon');
  const tituloEl = document.getElementById('resultadoModalTitulo');
  const subtituloEl = document.getElementById('resultadoModalSubtitulo');
  const chapaEl = document.getElementById('resultadoModalChapa');
  const mensagemEl = document.getElementById('resultadoModalMensagem');
  const detalhesEl = document.getElementById('resultadoModalDetalhes');

  const cfg = {
    comprar: { icon: 'fa-cart-shopping', label: 'Pedido de compra necessário', cls: 'comprar' },
    fabricar: { icon: 'fa-industry', label: 'Produção interna viável', cls: 'fabricar' },
    existente: { icon: 'fa-circle-check', label: 'Código já cadastrado', cls: 'existente' }
  };

  const c = cfg[tipo] || cfg.comprar;

  icon.innerHTML = `<i class="fas ${c.icon}"></i>`;
  tituloEl.textContent = titulo || 'Resultado da análise';
  subtituloEl.textContent = c.label;

  chapaEl.innerHTML = [
    criarLinhaModalResultado('Material', dadosChapa?.material || '—'),
    criarLinhaModalResultado('Espessura', `${dadosChapa?.bitola ?? '—'} mm`),
    criarLinhaModalResultado('Largura', `${dadosChapa?.largura ?? '—'} mm`),
    criarLinhaModalResultado('Comprimento', `${dadosChapa?.comprimento ?? '—'} mm`)
  ].join('');

  const linhas = obterHtmlLimpoMensagemResultado(mensagem);
  mensagemEl.innerHTML = linhas.map(l => `<div>${l}</div>`).join('');
  detalhesEl.innerHTML = `<span class="resultado-modal-badge ${c.cls}">${c.label}</span>`;

  modal.classList.add('show');
  modal.setAttribute('aria-hidden', 'false');
}

(function inicializarModalResultado() {
  const modal = document.getElementById('resultado-modal');
  const btnFechar = document.getElementById('resultadoModalFechar');
  const btnOk = document.getElementById('resultadoModalOk');

  if (!modal) return;

  btnFechar?.addEventListener('click', fecharResultadoModal);
  btnOk?.addEventListener('click', fecharResultadoModal);

  modal.addEventListener('click', (e) => {
    if (e.target === modal) fecharResultadoModal();
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') fecharResultadoModal();
  });
})();
