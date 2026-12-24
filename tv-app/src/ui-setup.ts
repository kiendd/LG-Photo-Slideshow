import type { TvApiClient } from './api.js';

export interface SetupUiOptions {
  container: HTMLElement;
  api: TvApiClient;
  initialUrl?: string | null;
  onConnected: (serverUrl: string) => void;
  onCancel?: () => void;
}

export class SetupUi {
  private readonly container: HTMLElement;
  private readonly api: TvApiClient;
  private readonly onConnected: (serverUrl: string) => void;
  private readonly onCancel?: () => void;

  constructor(options: SetupUiOptions) {
    this.container = options.container;
    this.api = options.api;
    this.onConnected = options.onConnected;
    this.onCancel = options.onCancel;
  }

  show(initialUrl?: string | null): void {
    this.container.innerHTML = '';

    const card = document.createElement('div');
    card.className = 'modal-card';

    const title = document.createElement('h2');
    title.textContent = 'Kết nối Companion Server';
    card.appendChild(title);

    const sub = document.createElement('p');
    sub.className = 'modal-subtitle';
    sub.textContent =
      'Nhập địa chỉ IP:port hiển thị trên Raspberry Pi 2 đang gắn ổ USB ảnh (ví dụ: 192.168.1.10:3456).';
    card.appendChild(sub);

    const input = document.createElement('input');
    input.type = 'text';
    input.className = 'tv-input';
    input.placeholder = '192.168.1.10:3456';
    input.value = (initialUrl ?? this.api.getServerUrl() ?? '').replace(/^http:\/\//i, '');
    input.setAttribute('data-focusable', 'true');
    card.appendChild(input);

    const errorEl = document.createElement('div');
    errorEl.className = 'form-error hidden';
    card.appendChild(errorEl);

    const btnRow = document.createElement('div');
    btnRow.className = 'btn-row';

    const connectBtn = document.createElement('button');
    connectBtn.type = 'button';
    connectBtn.className = 'tv-btn primary';
    connectBtn.textContent = 'Kết nối & Bắt đầu chiếu';
    connectBtn.setAttribute('data-focusable', 'true');
    btnRow.appendChild(connectBtn);

    if (this.onCancel && this.api.getServerUrl()) {
      const cancelBtn = document.createElement('button');
      cancelBtn.type = 'button';
      cancelBtn.className = 'tv-btn';
      cancelBtn.textContent = 'Huỷ';
      cancelBtn.setAttribute('data-focusable', 'true');
      cancelBtn.onclick = () => {
        this.hide();
        this.onCancel?.();
      };
      btnRow.appendChild(cancelBtn);
    }

    card.appendChild(btnRow);
    this.container.appendChild(card);
    this.container.classList.remove('hidden');

    const submit = async () => {
      const raw = input.value.trim();
      errorEl.classList.add('hidden');
      connectBtn.disabled = true;
      connectBtn.textContent = 'Đang kiểm tra kết nối...';

      const ok = await this.api.testConnection(raw);
      connectBtn.disabled = false;
      connectBtn.textContent = 'Kết nối & Bắt đầu chiếu';

      if (!ok) {
        errorEl.textContent =
          'Không kết nối được tới server. Vui lòng kiểm tra địa chỉ IP:port và mạng LAN.';
        errorEl.classList.remove('hidden');
        input.focus();
        return;
      }

      const saved = this.api.saveServerUrl(raw);
      this.hide();
      this.onConnected(saved);
    };

    connectBtn.onclick = () => {
      void submit();
    };
    input.onkeydown = (ev) => {
      if (ev.keyCode === 13 || ev.key === 'Enter') {
        ev.preventDefault();
        void submit();
      } else if (ev.keyCode === 40 || ev.key === 'ArrowDown') {
        ev.preventDefault();
        connectBtn.focus();
      }
    };
    connectBtn.onkeydown = (ev) => {
      if (ev.keyCode === 38 || ev.key === 'ArrowUp') {
        ev.preventDefault();
        input.focus();
      }
    };

    input.focus();
  }

  hide(): void {
    this.container.classList.add('hidden');
    this.container.innerHTML = '';
  }
}
