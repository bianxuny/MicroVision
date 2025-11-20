// 科学显微镜可视化交互功能
document.addEventListener('DOMContentLoaded', function() {
    const microscopeView = document.querySelector('.microscope-view');
    const magnifiedArea = document.querySelector('.magnified-area');
    const imageInput = document.getElementById('imageInput');
    const targetSelect = document.getElementById('targetSelect');
    const clearButton = document.getElementById('clearImage');
    let objectUrl = null;
    let lastFileType = null;
    
    // 添加鼠标悬停效果
    magnifiedArea.addEventListener('mouseenter', function() {
        this.style.transform = 'scale(1.1)';
        this.style.transition = 'transform 0.3s ease';
    });
    
    magnifiedArea.addEventListener('mouseleave', function() {
        this.style.transform = 'scale(1)';
    });
    
    // 添加点击放大功能
    magnifiedArea.addEventListener('click', function() {
        this.style.transform = 'scale(1.3)';
        this.style.zIndex = '25';
        
        // 显示详细信息
        showDetails();
    });

    // 处理本地图片或视频上传（支持 JPG/PNG 和 MP4/MOV）
    imageInput && imageInput.addEventListener('change', function(e) {
        const file = e.target.files && e.target.files[0];
        if (!file) return;
        const isImage = /^image\/(jpeg|png)$/.test(file.type);
        const isVideo = /^video\/(mp4|quicktime|mov)$/.test(file.type) || file.name.match(/\.mov$/i);
        if (!isImage && !isVideo) {
            alert('请选择 JPG/PNG 图片或 MP4/MOV 视频文件');
            return;
        }
        if (objectUrl) {
            URL.revokeObjectURL(objectUrl);
            objectUrl = null;
        }
        objectUrl = URL.createObjectURL(file);
        lastFileType = file.type || null;
        applyBackground(objectUrl, file);
    });

    // 清除图片
    clearButton && clearButton.addEventListener('click', function() {
        if (objectUrl) {
            URL.revokeObjectURL(objectUrl);
            objectUrl = null;
        }
        resetBackground();
    });

    // 目标切换时，若已有文件则重新应用到新目标
    targetSelect && targetSelect.addEventListener('change', function() {
        if (objectUrl) {
            // Re-apply using last known file type (if any) so videos will reattach correctly
            const fakeFile = lastFileType ? { type: lastFileType } : null;
            applyBackground(objectUrl, fakeFile);
        }
    });

    function clearTargetMedia(el) {
        if (!el) return;
        // remove any inserted background video elements
        const existing = el.querySelectorAll('video._bg');
        existing.forEach(v => {
            v.pause();
            v.remove();
        });
        // also clear background-image style
        el.style.backgroundImage = '';
        el.style.backgroundSize = '';
        el.style.backgroundPosition = '';
        el.style.backgroundRepeat = '';
        el.style.backgroundClip = '';
    }

    // 应用图片或视频到目标区域；file 可为 null（使用 url 作为回退）
    function applyBackground(url, file) {
        const target = targetSelect && targetSelect.value === 'whole' ? microscopeView : magnifiedArea;
        const other = target === microscopeView ? magnifiedArea : microscopeView;
        if (!target) return;

        // clear any previous media in both targets
        clearTargetMedia(target);
        clearTargetMedia(other);

        const isVideoFile = file && file.type && file.type.startsWith('video');

        if (isVideoFile) {
            // insert a video element that covers the target
            const v = document.createElement('video');
            v.className = '_bg';
            v.src = url;
            v.autoplay = true;
            v.loop = true;
            v.muted = true;
            v.playsInline = true;
            // style to fill the target container
            v.style.position = 'absolute';
            v.style.left = '0';
            v.style.top = '0';
            v.style.width = '100%';
            v.style.height = '100%';
            v.style.objectFit = 'cover';
            v.style.zIndex = '5';
            target.appendChild(v);
            console.log(`视频已应用到: ${target === microscopeView ? '整个圆' : '放大圆'}`);
        } else {
            // default to image background (or URL fallback)
            target.style.backgroundImage = `url("${url}")`;
            target.style.backgroundPosition = 'center center';
            target.style.backgroundRepeat = 'no-repeat';

            if (target === microscopeView) {
                target.style.backgroundSize = 'cover';
                target.style.backgroundClip = 'border-box';
            } else {
                target.style.backgroundSize = '120px 120px';
                target.style.backgroundClip = 'border-box';
            }

            console.log(`图片已应用到: ${target === microscopeView ? '整个圆' : '放大圆'}`);
        }
    }

    function resetBackground() {
        // remove any background media (images/videos) and restore defaults
        clearTargetMedia(microscopeView);
        clearTargetMedia(magnifiedArea);
        lastFileType = null;
        console.log('已清除所有背景媒体，恢复原始样式');
    }
    
    // 添加细胞动画效果
    const cells = document.querySelectorAll('.cell, .tissue-cell, .colored-cell');
    cells.forEach((cell, index) => {
        // 随机动画延迟
        cell.style.animationDelay = `${index * 0.1}s`;
        cell.style.animation = 'pulse 2s infinite';
    });
    
    // Coordinates display and pointer-controlled coordinate updates removed.

// --- Dragging for magnified-area, brackets and coordinates ---
(function() {
    const draggableSelectors = ['.magnified-area', '.bracket'];
    let dragging = false;
    let dragTarget = null;
    let start = null;
    let orig = null;

    function onPointerDown(e) {
        // only left mouse
        if (e.button !== 0) return;
        const el = e.target.closest && e.target.closest('.magnified-area, .bracket');
        if (!el) return;
        dragging = true;
        dragTarget = document.querySelector('.magnified-area'); // always move the magnified-area container
        start = { x: e.clientX, y: e.clientY };
        const rect = dragTarget.getBoundingClientRect();
        orig = { left: rect.left, top: rect.top };
        dragTarget.setPointerCapture?.(e.pointerId);
        dragTarget.classList.add('dragging');
        document.body.classList.add('dragging');
    }

    function onPointerMove(e) {
        if (!dragging || !dragTarget || !start || !orig) return;
        const dx = e.clientX - start.x;
        const dy = e.clientY - start.y;
        const containerRect = document.querySelector('.container').getBoundingClientRect();
        const newLeft = orig.left + dx - containerRect.left;
        const newTop = orig.top + dy - containerRect.top;
        // set as percentage to be responsive
        const pctLeft = (newLeft / containerRect.width) * 100;
        const pctTop = (newTop / containerRect.height) * 100;
        dragTarget.style.left = pctLeft + '%';
        dragTarget.style.top = pctTop + '%';
        // prevent any outside pointer handlers from interfering while dragging
        if (typeof lastPos !== 'undefined') lastPos = null;
    }

    function onPointerUp(e) {
        if (!dragging) return;
        dragging = false;
        dragTarget && dragTarget.releasePointerCapture?.(e.pointerId);
        dragTarget && dragTarget.classList.remove('dragging');
        document.body.classList.remove('dragging');
        dragTarget = null;
        start = null;
        orig = null;
    }

    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('pointermove', onPointerMove);
    document.addEventListener('pointerup', onPointerUp);
})();
});

// 显示详细信息
function showDetails() {
    const details = document.createElement('div');
    details.innerHTML = `
        <div style="
            position: fixed;
            top: 50%;
            left: 50%;
            transform: translate(-50%, -50%);
            background: rgba(0,0,0,0.9);
            color: white;
            padding: 20px;
            border-radius: 10px;
            z-index: 1000;
            text-align: left;
            max-width: 300px;
        ">
            <h3>Zoom Area</h3>
            <p>Coordinate: (54.07, -17.03)</p>
            <p>Magnification: 1000x</p>
            <p>Cell type: mixed cell population</p>
            <button onclick="this.parentElement.parentElement.remove()" 
                    style="margin-top: 10px; padding: 5px 15px; background: #57ff81b0; color: white; border: none; border-radius: 5px; cursor: pointer;">
                Close
            </button>
        </div>
    `;
    document.body.appendChild(details);
}

// 添加CSS动画
const style = document.createElement('style');
style.textContent = `
    @keyframes pulse {
        0%, 100% { opacity: 0.8; }
        50% { opacity: 1; }
    }
    
    .magnified-area:hover {
        box-shadow: 0 0 20px rgba(74, 144, 226, 0.5);
    }
    
    .cell:hover, .tissue-cell:hover {
        transform: scale(1.1);
        transition: transform 0.2s ease;
    }
`;
document.head.appendChild(style);


// External grid canvas removed
