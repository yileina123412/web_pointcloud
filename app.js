/**
 * 电力线点云Web可视化系统 - 移动端优化版 + 新布局
 * 支持手势控制和自动隐藏面板
 */

class PowerlineVisualization {
    constructor() {
        // Three.js核心对象
        this.scene = null;
        this.camera = null;
        this.renderer = null;
        this.controls = null;
        
        // ROS连接
        this.ros = null;
        this.topics = {};
        
        // 可视化对象
        this.powerlineCloud = null;
        this.environmentCloud = null;
        this.obstacleMarkers = [];
        
        // 移动端控制
        this.isMobile = this.detectMobile();
        this.panelsVisible = false;
        this.autoHideTimer = null;
        this.touchStartY = 0;
        this.touchStartX = 0;
        this.isSwipeGesture = false;
        
        // 布局容器
        this.leftPanel = null;
        this.rightPanel = null;

        this.cameraCanvas = null;
        this.cameraContext = null;
        this.lastCameraUpdate = 0;
        
        
        // 统计信息
        this.stats = {
            frameCount: 0,
            lastTime: Date.now(),
            renderFrameCount: 0,
            renderLastTime: Date.now(),
            pointCount: 0,
            redZoneObstacles: 0,
            yellowZoneObstacles: 0
        };
        
        // 配置参数
        this.config = {
            rosUrl: this.getRosWebSocketUrl(),
            pointSize: 0.05,
            topics: {
                powerline: '/powerline_cloud_web',
                environment: '/environment_cloud_web',
                obstacles: '/republished_markers',
                camera: '/hikrobot_camera/rgb_small',  // 添加这行
                proximityInfo: '/advanced_obstacle/proximity_info'  // 添加这行
            },
            camera: {
                displayWidth: 640,  // 提高显示分辨率
                displayHeight: 426,
                maxFps: 30  // 提高帧率
            },
            mobile: {
                swipeThreshold: 50,     // 滑动阈值（像素）
                autoHideDelay: 5000,    // 自动隐藏延迟（毫秒）
                hintShowDelay: 2000     // 提示显示延迟
            }
        };
        
        // 初始化系统
        this.init();
    }
    
    /**
     * 检测是否为移动设备
     */
    detectMobile() {
        const userAgent = navigator.userAgent || navigator.vendor || window.opera;
        
        // 检测移动设备
        const isMobileDevice = /android|webos|iphone|ipad|ipod|blackberry|iemobile|opera mini/i.test(userAgent);
        
        // 检测触摸支持
        const isTouchDevice = 'ontouchstart' in window || navigator.maxTouchPoints > 0;
        
        // 检测屏幕尺寸
        const isSmallScreen = window.innerWidth <= 768;
        
        const mobile = isMobileDevice || (isTouchDevice && isSmallScreen);
        
        console.log('🔍 设备检测:', {
            userAgent: userAgent.substring(0, 50) + '...',
            isMobileDevice,
            isTouchDevice,
            isSmallScreen,
            screenSize: `${window.innerWidth}x${window.innerHeight}`,
            finalResult: mobile
        });
        
        return mobile;
    }
    
    /**
     * 自动获取ROS WebSocket URL
     */
    getRosWebSocketUrl() {
        const hostname = window.location.hostname;
        if (hostname === 'localhost' || hostname === '127.0.0.1') {
            return 'ws://localhost:9090';
        }
        return `ws://${hostname}:9090`;
    }
    
    /**
     * 获取渲染容器尺寸
     */
    getContainerSize() {
        const leftPanel = document.querySelector('.left-panel');
        if (leftPanel) {
            return {
                width: leftPanel.clientWidth,
                height: leftPanel.clientHeight
            };
        }
        // fallback到原来的计算方式
        return {
            width: window.innerWidth,
            height: window.innerHeight
        };
    }
    
    /**
     * 初始化整个系统
     */
    async init() {
        try {
            console.log('🚀 初始化电力线点云可视化系统...');
            console.log('📱 移动端模式:', this.isMobile);
            
            // 获取布局元素
            this.leftPanel = document.querySelector('.left-panel');
            this.rightPanel = document.querySelector('.right-panel');
            
            this.initThreeJS();
            this.initCameraDisplay();  // 添加这行
            this.setupEventListeners();
            this.setupMobileGestures();
            
            await this.connectROS();
            this.animate();
            
            // 移动端特定初始化
            if (this.isMobile) {
                this.initMobileFeatures();
            }
            
            console.log('✅ 系统初始化完成');
        } catch (error) {
            console.error('❌ 系统初始化失败:', error);
            this.showError('系统初始化失败: ' + error.message);
        }
    }
    
    /**
     * 初始化移动端特性
     */
    initMobileFeatures() {
        if (!this.isMobile) {
            // 桌面端确保正常显示
            console.log('🖥️ 桌面端模式，跳过移动端特性');
            return;
        }
        
        console.log('📱 初始化移动端特性...');
        
        // 显示手势提示
        setTimeout(() => {
            this.showMobileHint('👆 下滑显示控制面板');
        }, this.config.mobile.hintShowDelay);
        
        // 隐藏面板
        // this.hidePanels();
        
        // 阻止默认的拖拽和选择行为
        document.addEventListener('touchstart', this.preventDefaultTouch, { passive: false });
        document.addEventListener('touchmove', this.preventDefaultTouch, { passive: false });
        
        console.log('✅ 移动端特性初始化完成');
    }
    
    /**
     * 阻止默认触摸行为
     */
    preventDefaultTouch(e) {
        // 只阻止非控制面板区域的默认行为
        if (!e.target.closest('#controls') && !e.target.closest('#status')) {
            e.preventDefault();
        }
    }
    
    /**
     * 显示移动端提示
     */
    showMobileHint(message) {
        const hint = document.querySelector('.mobile-hint');
        if (hint) {
            hint.textContent = message;
            hint.style.display = 'block';
            
            setTimeout(() => {
                hint.style.display = 'none';
            }, 3000);
        }
    }
    
    /**
     * 设置移动端手势
     */
    setupMobileGestures() {
        if (!this.isMobile) {
            // 桌面端确保面板可见且正确布局
            console.log('🖥️ 桌面端模式，确保面板可见');
            this.rightPanel.classList.remove('mobile-visible');
            return;
        }
        
        console.log('👆 设置移动端手势...');
        
        // 监听触摸事件
        document.addEventListener('touchstart', (e) => {
            this.handleTouchStart(e);
        }, { passive: true });
        
        document.addEventListener('touchmove', (e) => {
            this.handleTouchMove(e);
        }, { passive: true });
        
        document.addEventListener('touchend', (e) => {
            this.handleTouchEnd(e);
        }, { passive: true });
        
        // 覆盖层点击关闭
        const overlay = document.getElementById('panelOverlay');
        overlay.addEventListener('click', () => {
            this.hidePanels();
        });
        
        // 移动端关闭按钮
        document.getElementById('mobileCloseControls').addEventListener('click', () => {
            this.hidePanels();
        });
        
        document.getElementById('mobileCloseStatus').addEventListener('click', () => {
            this.hidePanels();
        });
    }
    
    /**
     * 处理触摸开始
     */
    handleTouchStart(e) {
        if (e.touches.length === 1) {
            this.touchStartY = e.touches[0].clientY;
            this.touchStartX = e.touches[0].clientX;
            this.isSwipeGesture = false;
        }
    }
    
    /**
     * 处理触摸移动
     */
    handleTouchMove(e) {
        if (!this.isSwipeGesture && e.touches.length === 1) {
            const deltaY = e.touches[0].clientY - this.touchStartY;
            const deltaX = Math.abs(e.touches[0].clientX - this.touchStartX);
            
            // 检测是否为垂直滑动手势
            if (Math.abs(deltaY) > this.config.mobile.swipeThreshold && deltaX < 100) {
                this.isSwipeGesture = true;
                
                if (deltaY > 0 && this.touchStartY < 100) {
                    // 从顶部向下滑动 - 显示面板
                    console.log('👆 检测到下滑手势，显示面板');
                    this.showPanels();
                } else if (deltaY < 0 && this.panelsVisible) {
                    // 向上滑动 - 隐藏面板
                    console.log('👆 检测到上滑手势，隐藏面板');
                    this.hidePanels();
                }
            }
        }
    }
    
    /**
     * 处理触摸结束
     */
    handleTouchEnd(e) {
        this.isSwipeGesture = false;
    }
    
    /**
     * 显示面板（移动端）
     */
    showPanels() {
        if (!this.isMobile) return;
        
        console.log('📱 显示控制面板');
        
        const rightPanel = this.rightPanel;
        const overlay = document.getElementById('panelOverlay');
        
        rightPanel.classList.add('mobile-visible');
        overlay.style.display = 'block';
        
        // 延迟显示覆盖层透明度，确保动画效果
        setTimeout(() => {
            overlay.classList.add('active');
        }, 10);
        
        this.panelsVisible = true;
        
        // 设置自动隐藏
        this.resetAutoHideTimer();
    }
    
    /**
     * 隐藏面板（移动端）
     */
    hidePanels() {
        if (!this.isMobile) return;
        
        console.log('📱 隐藏控制面板');
        
        const rightPanel = this.rightPanel;
        const overlay = document.getElementById('panelOverlay');
        
        rightPanel.classList.remove('mobile-visible');
        overlay.classList.remove('active');
        
        // 延迟隐藏覆盖层
        setTimeout(() => {
            overlay.style.display = 'none';
        }, 300);
        
        this.panelsVisible = false;
        
        // 清除自动隐藏定时器
        if (this.autoHideTimer) {
            clearTimeout(this.autoHideTimer);
            this.autoHideTimer = null;
        }
    }
    
    /**
     * 重置自动隐藏定时器
     */
    resetAutoHideTimer() {
        if (!this.isMobile) return;
        
        if (this.autoHideTimer) {
            clearTimeout(this.autoHideTimer);
        }
        
        this.autoHideTimer = setTimeout(() => {
            if (this.panelsVisible) {
                console.log('⏰ 自动隐藏面板');
                this.hidePanels();
            }
        }, this.config.mobile.autoHideDelay);
    }
    
    /**
     * 初始化Three.js 3D场景
     */
    initThreeJS() {
        console.log('🎨 初始化3D场景...');
        
        // 获取左侧面板尺寸
        const containerSize = this.getContainerSize();
        
        // 创建场景
        this.scene = new THREE.Scene();
        this.scene.background = new THREE.Color(0x1a1a1a);
        
        // 创建相机 - 使用左侧面板尺寸
        this.camera = new THREE.PerspectiveCamera(
            75, 
            containerSize.width / containerSize.height, 
            0.1, 
            1000
        );
        this.camera.position.set(15, 15, 15);
        this.camera.lookAt(0, 0, 0);
        
        // 创建渲染器 - 使用左侧面板尺寸
        this.renderer = new THREE.WebGLRenderer({ 
            antialias: true,
            alpha: true 
        });
        this.renderer.setSize(containerSize.width, containerSize.height);
        this.renderer.shadowMap.enabled = true;
        this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
        
        // 添加到DOM
        const container = document.getElementById('container');
        container.appendChild(this.renderer.domElement);
        
        // 添加轨道控制器
        this.controls = new THREE.OrbitControls(this.camera, this.renderer.domElement);
        this.controls.enableDamping = true;
        this.controls.dampingFactor = 0.05;
        this.controls.maxDistance = 200;
        this.controls.minDistance = 1;
        
        // 移动设备优化
        if (this.isMobile) {
            this.controls.rotateSpeed = 0.8;
            this.controls.zoomSpeed = 0.8;
            this.controls.panSpeed = 0.6;
            
            // 触摸控制优化
            this.controls.touches = {
                ONE: THREE.TOUCH.ROTATE,
                TWO: THREE.TOUCH.DOLLY_PAN
            };
        } else {
            this.controls.rotateSpeed = 1.0;
            this.controls.zoomSpeed = 1.2;
            this.controls.panSpeed = 0.8;
        }
        
        // 添加坐标轴辅助器
        const axesHelper = new THREE.AxesHelper(10);
        this.scene.add(axesHelper);
        
        // 添加网格辅助器
        const gridHelper = new THREE.GridHelper(100, 100, 0x444444, 0x222222);
        this.scene.add(gridHelper);
        
        // 添加光源
        this.setupLights();
        
        console.log('✅ 3D场景初始化完成');
        console.log('📐 渲染尺寸:', `${containerSize.width}x${containerSize.height}`);
    }
    /**
     * 初始化相机显示
     */
    initCameraDisplay() {
        this.cameraCanvas = document.getElementById('cameraCanvas');
        this.cameraContext = this.cameraCanvas.getContext('2d');
        
        console.log('📷 相机显示初始化完成');
    }

    
/**
 * 更新相机图像显示
 */
updateCameraImage(message) {
    try {
        //  // 激进跳帧：每3帧处理1帧
        // if (!this.cameraFrameCounter) this.cameraFrameCounter = 0;
        // this.cameraFrameCounter++;
        // if (this.cameraFrameCounter % 3 !== 0) {
        //     return;
        // }
        
        // // 原有的帧率控制
        // const now = Date.now();
        // if (now - this.lastCameraUpdate < 100) {  // 最大10fps
        //     return;
        // }
        // this.lastCameraUpdate = now;

       // 根据设备类型调整帧率
    const now = Date.now();
    const frameInterval = this.isMobile ? 50 : 33; // 移动端20fps，桌面端30fps
    if (now - this.lastCameraUpdate < frameInterval) {
        return;
    }
    this.lastCameraUpdate = now;

        const { width, height, encoding } = message;
        let { data } = message;
        
        // 优化数据转换
        if (typeof data === 'string') {
            try {
                // 直接创建Uint8Array，避免逐字节循环
                const binaryString = atob(data);
                const len = binaryString.length;
                data = new Uint8Array(len);
                // 批量转换，更高效
                for (let i = 0; i < len; i += 1024) {
                    const end = Math.min(i + 1024, len);
                    for (let j = i; j < end; j++) {
                        data[j] = binaryString.charCodeAt(j);
                    }
                }
            } catch (e) {
                console.error('❌ 解码失败:', e);
                return;
            }
        }
        
        // 检查数据完整性
        const expectedLength = width * height * 3;
        if (!data || data.length !== expectedLength) {
            console.error('❌ 解码后数据长度不匹配:', {
                expected: expectedLength,
                actual: data ? data.length : 0
            });
            return;
        }
        
        // 更新状态显示
        document.getElementById('cameraStatus').textContent = '已连接';
        document.getElementById('cameraStatus').className = 'camera-status status-connected';
        document.getElementById('cameraInfo').style.display = 'none';

        // 获取canvas
        const canvas = this.cameraCanvas;
        const ctx = this.cameraContext;
        
        // 计算显示尺寸
        const aspectRatio = width / height;
        let displayWidth = this.config.camera.displayWidth;
        let displayHeight = Math.floor(displayWidth / aspectRatio);
        
        if (displayHeight > this.config.camera.displayHeight) {
            displayHeight = this.config.camera.displayHeight;
            displayWidth = Math.floor(displayHeight * aspectRatio);
        }
        
        // 设置canvas尺寸
        canvas.width = displayWidth;
        canvas.height = displayHeight;
        
        // 创建ImageData
        const imageData = ctx.createImageData(displayWidth, displayHeight);
        const pixels = imageData.data;
        
        // 高效缩放：预计算比例，减少重复计算
        const xRatio = width / displayWidth;
        const yRatio = height / displayHeight;

        for (let dy = 0; dy < displayHeight; dy++) {
            const srcY = Math.floor(dy * yRatio);
            const srcRowStart = srcY * width * 3;
            const dstRowStart = dy * displayWidth * 4;
            
            for (let dx = 0; dx < displayWidth; dx++) {
                const srcX = Math.floor(dx * xRatio);
                const srcIndex = srcRowStart + srcX * 3;
                const dstIndex = dstRowStart + dx * 4;
                
                // BGR -> RGB
                pixels[dstIndex] = data[srcIndex + 2];     // R
                pixels[dstIndex + 1] = data[srcIndex + 1]; // G
                pixels[dstIndex + 2] = data[srcIndex];     // B
                pixels[dstIndex + 3] = 255;                // A
            }
        }

//         // 移动端优化：简化缩放算法
// if (this.isMobile && (displayWidth !== width || displayHeight !== height)) {
//     // 移动端使用canvas自带的缩放，性能更好
//     const tempCanvas = document.createElement('canvas');
//     const tempCtx = tempCanvas.getContext('2d');
//     tempCanvas.width = width;
//     tempCanvas.height = height;
    
//     const tempImageData = tempCtx.createImageData(width, height);
//     const tempPixels = tempImageData.data;
    
//     // 直接BGR转RGB，不缩放
//     for (let i = 0; i < width * height; i++) {
//         const srcIndex = i * 3;
//         const dstIndex = i * 4;
//         tempPixels[dstIndex] = data[srcIndex + 2];     // R
//         tempPixels[dstIndex + 1] = data[srcIndex + 1]; // G
//         tempPixels[dstIndex + 2] = data[srcIndex];     // B
//         tempPixels[dstIndex + 3] = 255;                // A
//     }
    
//     tempCtx.putImageData(tempImageData, 0, 0);
//     ctx.drawImage(tempCanvas, 0, 0, displayWidth, displayHeight);
// } else {
//     // 桌面端使用原来的算法
//     const xRatio = width / displayWidth;
//     const yRatio = height / displayHeight;
    
//     for (let dy = 0; dy < displayHeight; dy++) {
//         const srcY = Math.floor(dy * yRatio);
//         const srcRowStart = srcY * width * 3;
//         const dstRowStart = dy * displayWidth * 4;
        
//         for (let dx = 0; dx < displayWidth; dx++) {
//             const srcX = Math.floor(dx * xRatio);
//             const srcIndex = srcRowStart + srcX * 3;
//             const dstIndex = dstRowStart + dx * 4;
            
//             pixels[dstIndex] = data[srcIndex + 2];     // R
//             pixels[dstIndex + 1] = data[srcIndex + 1]; // G
//             pixels[dstIndex + 2] = data[srcIndex];     // B
//             pixels[dstIndex + 3] = 255;                // A
//         }
//     }
    
//     ctx.putImageData(imageData, 0, 0);
// }
        
        // 绘制
        ctx.clearRect(0, 0, displayWidth, displayHeight);
        ctx.putImageData(imageData, 0, 0);
        
        console.log(`📷 相机图像已显示: ${width}x${height} -> ${displayWidth}x${displayHeight}`);

        const processingTime = Date.now() - now;
        if (processingTime > 50) {  // 如果处理时间超过50ms就警告
            console.warn(`相机图像处理耗时: ${processingTime}ms`);
        }
        
    } catch (error) {
        console.error('❌ 相机图像更新失败:', error);
        document.getElementById('cameraStatus').textContent = '显示错误';
        document.getElementById('cameraStatus').className = 'camera-status status-disconnected';
    }
}

    /**
     * 设置光源
     */
    setupLights() {
        // 环境光
        const ambientLight = new THREE.AmbientLight(0x404040, 0.6);
        this.scene.add(ambientLight);
        
        // 主方向光
        const directionalLight = new THREE.DirectionalLight(0xffffff, 0.8);
        directionalLight.position.set(50, 50, 25);
        directionalLight.castShadow = true;
        directionalLight.shadow.mapSize.width = 2048;
        directionalLight.shadow.mapSize.height = 2048;
        this.scene.add(directionalLight);
        
        // 补充光源
        const fillLight = new THREE.DirectionalLight(0x4080ff, 0.3);
        fillLight.position.set(-25, 20, -25);
        this.scene.add(fillLight);
    }
    
    /**
     * 连接到ROS系统
     */
    connectROS() {
        return new Promise((resolve, reject) => {
            console.log('🔌 连接ROS系统...');
            
            this.ros = new ROSLIB.Ros({
                url: this.config.rosUrl
            });
            
            this.ros.on('connection', () => {
                console.log('✅ ROS连接成功!');
                this.updateConnectionStatus('已连接', 'connected');
                this.hideLoading();
                this.subscribeToTopics();
                resolve();
            });
            
            this.ros.on('error', (error) => {
                console.error('❌ ROS连接错误:', error);
                this.updateConnectionStatus('连接错误', 'disconnected');
                this.showError('无法连接到ROS系统。请确保rosbridge_server正在运行。');
                reject(error);
            });
            
            this.ros.on('close', () => {
                console.log('🔌 ROS连接已关闭');
                this.updateConnectionStatus('连接断开', 'disconnected');
                this.showError('ROS连接已断开');
            });
        });
    }
    
    /**
     * 订阅ROS话题
     */
    subscribeToTopics() {
        console.log('📡 订阅ROS话题...');
        
        // 订阅电力线点云
        this.topics.powerline = new ROSLIB.Topic({
            ros: this.ros,
            name: this.config.topics.powerline,
            messageType: 'std_msgs/Float32MultiArray'
        });
        
        this.topics.powerline.subscribe((message) => {
            console.log('🔥 收到电力线点云数据，点数:', message.data ? message.data.length / 3 : 0);
            this.updatePointCloudFromArray(message, 'powerline');
            this.updateDataStats();
        });
        
        // 订阅环境点云
        this.topics.environment = new ROSLIB.Topic({
            ros: this.ros,
            name: this.config.topics.environment,
            messageType: 'std_msgs/Float32MultiArray'
        });
        
        this.topics.environment.subscribe((message) => {
            console.log('🔥 收到环境点云数据，点数:', message.data ? message.data.length / 3 : 0);
            this.updatePointCloudFromArray(message, 'environment');
        });
        
        // 订阅障碍物标记
        this.topics.obstacles = new ROSLIB.Topic({
            ros: this.ros,
            name: this.config.topics.obstacles,
            messageType: 'visualization_msgs/MarkerArray'
        });
        
        this.topics.obstacles.subscribe((message) => {
            console.log('🔥 收到障碍物标记数据');
            this.updateObstacleMarkers(message);
        });

        // 订阅相机图像（在现有订阅后添加）
        this.topics.camera = new ROSLIB.Topic({
            ros: this.ros,
            name: this.config.topics.camera,
            messageType: 'sensor_msgs/Image',
            queue_length: 1,  // 添加这行，只保留最新消息
            queue_size: 1     // 添加这行，备用参数
        });

        this.topics.camera.subscribe((message) => {
            this.updateCameraImage(message);
        });

        // 订阅近距离预警信息
        this.topics.proximityInfo = new ROSLIB.Topic({
            ros: this.ros,
            name: this.config.topics.proximityInfo,
            messageType: 'std_msgs/String'
        });

        this.topics.proximityInfo.subscribe((message) => {
            this.parseProximityInfo(message.data);
        });
        
        console.log('✅ 话题订阅完成');
    }
    

    /**
     * 解析近距离预警信息
     */
    parseProximityInfo(infoString) {
        try {
            const parts = infoString.split('|');
            let redClusters = 0;
            let yellowClusters = 0;
            
            for (const part of parts) {
                if (part.startsWith('RED_CLUSTERS:')) {
                    redClusters = parseInt(part.split(':')[1]) || 0;
                } else if (part.startsWith('YELLOW_CLUSTERS:')) {
                    yellowClusters = parseInt(part.split(':')[1]) || 0;
                }
            }
            
            this.stats.redZoneObstacles = redClusters;
            this.stats.yellowZoneObstacles = yellowClusters;
            
            console.log('近距离预警更新:', {
                红色区域: redClusters,
                黄色区域: yellowClusters
            });
            
        } catch (error) {
            console.error('解析近距离预警信息失败:', error);
        }
    }
    /**
     * 从Float32MultiArray更新点云显示
     */
    updatePointCloudFromArray(message, type) {
        try {
            if (!message.data || message.data.length === 0) {
                console.warn(`⚠️ ${type}点云数据为空`);
                return;
            }
            
            const pointCount = message.data.length / 3;
            
            if (pointCount === 0) {
                console.warn(`⚠️ ${type}点云为空`);
                return;
            }
            
            console.log(`📊 ${type}点云包含 ${pointCount} 个点`);
            
            // 创建几何体
            const geometry = new THREE.BufferGeometry();
            const positions = new Float32Array(message.data);
            const colors = new Float32Array(pointCount * 3);
            
            // 设置颜色
            for (let i = 0; i < pointCount; i++) {
                if (type === 'powerline') {
                    colors[i * 3] = 1.0;     // 红色 - 电力线
                    colors[i * 3 + 1] = 0.2;
                    colors[i * 3 + 2] = 0.2;
                } else {
                    colors[i * 3] = 0.2;     // 蓝灰色 - 环境
                    colors[i * 3 + 1] = 0.6;
                    colors[i * 3 + 2] = 0.8;
                }
            }
            
            geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
            geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
            
            // 创建材质
            const material = new THREE.PointsMaterial({
                size: this.config.pointSize,
                vertexColors: true,
                sizeAttenuation: true
            });
            
            // 移除旧的点云
            if (type === 'powerline' && this.powerlineCloud) {
                this.scene.remove(this.powerlineCloud);
                this.powerlineCloud.geometry.dispose();
                this.powerlineCloud.material.dispose();
            } else if (type === 'environment' && this.environmentCloud) {
                this.scene.remove(this.environmentCloud);
                this.environmentCloud.geometry.dispose();
                this.environmentCloud.material.dispose();
            }
            
            // 创建新的点云对象
            const pointCloud = new THREE.Points(geometry, material);
            
            // 保存引用并添加到场景
            if (type === 'powerline') {
                this.powerlineCloud = pointCloud;
                this.stats.pointCount = pointCount;
            } else {
                this.environmentCloud = pointCloud;
            }
            
            this.scene.add(pointCloud);
            console.log(`✅ 成功显示 ${pointCount} 个${type}点`);
            
        } catch (error) {
            console.error(`❌ 更新${type}点云失败:`, error);
        }
    }
    
    /**
     * 更新障碍物标记
     */
    updateObstacleMarkers(message) {
        try {
            // 清除旧的标记
            this.clearObstacleMarkers();
            
            if (!message.markers || message.markers.length === 0) {
                this.stats.obstacleCount = 0;
                return;
            }
            
            let cubeCount = 0;
            
            // 处理新的标记
            for (let i = 0; i < message.markers.length; i++) {
                const marker = message.markers[i];
                
                if (marker.action === 0) { // ADD
                    if (marker.type === 1) { // CUBE
                        this.addCubeMarker(marker);
                        cubeCount++;
                    } else if (marker.type === 9) { // TEXT_VIEW_FACING
                        this.addTextMarker(marker);
                    }
                }
            }
            
            // this.stats.obstacleCount = cubeCount;
            
        } catch (error) {
            console.error('❌ 更新障碍物标记失败:', error);
        }
    }
    
    /**
     * 清除所有障碍物标记
     */
    clearObstacleMarkers() {
        this.obstacleMarkers.forEach(marker => {
            this.scene.remove(marker);
            if (marker.geometry) marker.geometry.dispose();
            if (marker.material) {
                if (marker.material.map) marker.material.map.dispose();
                marker.material.dispose();
            }
        });
        this.obstacleMarkers = [];
    }

    /**
     * 坐标系转换函数 - 与Python转换器保持一致
     * ROS坐标系 -> Three.js坐标系
     */
    convertCoordinate(x, y, z) {
        return {
            x: -y,  // converted_x = -float(y)
            y: z,   // converted_y = float(z)
            z: -x   // converted_z = -float(x)
        };
    }

    /**
     * 四元数坐标转换
     */
    convertQuaternion(x, y, z, w) {
        // 根据坐标轴变换调整四元数
        return {
            x: -y,  // 对应于新的x轴(-y)
            y: z,   // 对应于新的y轴(z)  
            z: -x,  // 对应于新的z轴(-x)
            w: w    // w分量保持不变
        };
    }

    
    /**
     * 添加立方体标记
     */
    addCubeMarker(marker) {
        try {
            const geometry = new THREE.BoxGeometry(
                marker.scale.y,
                marker.scale.z,
                marker.scale.x
            );
            
            const material = new THREE.MeshBasicMaterial({
                color: new THREE.Color(marker.color.r, marker.color.g, marker.color.b),
                transparent: true,
                opacity: marker.color.a,
                wireframe: true,
                wireframeLinewidth: 2
            });
            
            const cube = new THREE.Mesh(geometry, material);
            
            // 应用坐标转换 - 与点云转换器保持一致
            const convertedPos = this.convertCoordinate(
                marker.pose.position.x,
                marker.pose.position.y,
                marker.pose.position.z
            );
            
            // 设置转换后的位置
            cube.position.set(
                convertedPos.x,
                convertedPos.y,
                convertedPos.z
            );
            
            // 旋转也需要相应调整
            const convertedQuat = this.convertQuaternion(
                marker.pose.orientation.x,
                marker.pose.orientation.y,
                marker.pose.orientation.z,
                marker.pose.orientation.w
            );
            
            cube.quaternion.set(
                convertedQuat.x,
                convertedQuat.y,
                convertedQuat.z,
                convertedQuat.w
            );
            
            this.scene.add(cube);
            this.obstacleMarkers.push(cube);
            
            console.log('✅ 添加立方体标记:', {
                ID: marker.id,
                原始位置: `(${marker.pose.position.x.toFixed(2)}, ${marker.pose.position.y.toFixed(2)}, ${marker.pose.position.z.toFixed(2)})`,
                转换位置: `(${convertedPos.x.toFixed(2)}, ${convertedPos.y.toFixed(2)}, ${convertedPos.z.toFixed(2)})`
            });
            
        } catch (error) {
            console.error('❌ 添加立方体标记失败:', error);
        }
    }
    
    /**
     * 添加文本标记
     */
    addTextMarker(marker) {
        try {
            // 创建文本纹理
            const canvas = document.createElement('canvas');
            const context = canvas.getContext('2d');
            canvas.width = 512;
            canvas.height = 128;
            
            // 设置文本样式
            context.fillStyle = 'rgba(0, 0, 0, 0.8)';
            context.fillRect(0, 0, canvas.width, canvas.height);
            
            context.fillStyle = 'white';
            context.font = 'bold 48px Arial';
            context.textAlign = 'center';
            context.textBaseline = 'middle';
            
            // 绘制文本
            const text = marker.text || `Marker_${marker.id}`;
            context.fillText(text, canvas.width / 2, canvas.height / 2);
            
            // 创建纹理和材质
            const texture = new THREE.CanvasTexture(canvas);
            const material = new THREE.SpriteMaterial({ 
                map: texture,
                transparent: true
            });
            
            const sprite = new THREE.Sprite(material);
            
            // 应用坐标转换
            const convertedPos = this.convertCoordinate(
                marker.pose.position.x,
                marker.pose.position.y,
                marker.pose.position.z
            );
            
            // 设置转换后的位置
            sprite.position.set(
                convertedPos.x,
                convertedPos.y,
                convertedPos.z
            );
            
            const scaleX = marker.scale ? marker.scale.z || 2 : 2;
            sprite.scale.set(scaleX * 2, scaleX * 0.5, 1);
            
            this.scene.add(sprite);
            this.obstacleMarkers.push(sprite);
            
            console.log('✅ 添加文本标记:', {
                文本: text,
                ID: marker.id,
                原始位置: `(${marker.pose.position.x.toFixed(2)}, ${marker.pose.position.y.toFixed(2)}, ${marker.pose.position.z.toFixed(2)})`,
                转换位置: `(${convertedPos.x.toFixed(2)}, ${convertedPos.y.toFixed(2)}, ${convertedPos.z.toFixed(2)})`
            });
            
        } catch (error) {
            console.error('❌ 添加文本标记失败:', error);
        }
    }

    
    /**
     * 设置事件监听器
     */
    setupEventListeners() {
        // 显示控制
        document.getElementById('showPowerline').addEventListener('change', (e) => {
            if (this.powerlineCloud) {
                this.powerlineCloud.visible = e.target.checked;
            }
            if (this.isMobile) this.resetAutoHideTimer();
        });
        
        document.getElementById('showEnvironment').addEventListener('change', (e) => {
            if (this.environmentCloud) {
                this.environmentCloud.visible = e.target.checked;
            }
            if (this.isMobile) this.resetAutoHideTimer();
        });
        
        document.getElementById('showObstacles').addEventListener('change', (e) => {
            this.obstacleMarkers.forEach(marker => {
                marker.visible = e.target.checked;
            });
            if (this.isMobile) this.resetAutoHideTimer();
        });
        
        // 视角重置
        document.getElementById('resetView').addEventListener('click', () => {
            this.camera.position.set(15, 15, 15);
            this.camera.lookAt(0, 0, 0);
            this.controls.reset();
            if (this.isMobile) this.resetAutoHideTimer();
        });
        
        // 全屏切换
        document.getElementById('toggleFullscreen').addEventListener('click', () => {
            this.toggleFullscreen();
            if (this.isMobile) this.resetAutoHideTimer();
        });
        
        // 点云大小调节
        const pointSizeSlider = document.getElementById('pointSize');
        const pointSizeValue = document.getElementById('pointSizeValue');
        
        pointSizeSlider.addEventListener('input', (e) => {
            this.config.pointSize = parseFloat(e.target.value);
            pointSizeValue.textContent = this.config.pointSize.toFixed(2);
            
            // 更新现有点云的大小
            if (this.powerlineCloud) {
                this.powerlineCloud.material.size = this.config.pointSize;
            }
            if (this.environmentCloud) {
                this.environmentCloud.material.size = this.config.pointSize;
            }
            
            if (this.isMobile) this.resetAutoHideTimer();
        });
        
        // 重连按钮
        document.getElementById('reconnectBtn').addEventListener('click', () => {
            this.hideError();
            this.showLoading();
            this.connectROS().catch(error => {
                this.showError('重连失败: ' + error.message);
            });
        });
        
        // 窗口大小调整
        window.addEventListener('resize', () => {
            this.handleWindowResize();
        });
        
        // 键盘快捷键（桌面端）
        if (!this.isMobile) {
            window.addEventListener('keydown', (e) => {
                switch(e.key) {
                    case 'r':
                    case 'R':
                        document.getElementById('resetView').click();
                        break;
                    case 'f':
                    case 'F':
                        this.toggleFullscreen();
                        break;
                }
            });
        }
    }
    
    /**
     * 处理窗口尺寸变化
     */
    handleWindowResize() {
        const containerSize = this.getContainerSize();
        
        // 更新相机宽高比
        this.camera.aspect = containerSize.width / containerSize.height;
        this.camera.updateProjectionMatrix();
        
        // 更新渲染器尺寸
        this.renderer.setSize(containerSize.width, containerSize.height);
        
        // 重新检测移动设备状态
        const wasMobile = this.isMobile;
        this.isMobile = this.detectMobile();
        
        if (wasMobile !== this.isMobile) {
            console.log('📱 设备模式变化:', wasMobile, '->', this.isMobile);
            if (this.isMobile) {
                this.initMobileFeatures();
            } else {
                this.hidePanels();
            }
        }
        
        console.log('📐 渲染器尺寸已更新:', `${containerSize.width}x${containerSize.height}`);
    }
    
    /**
     * 切换全屏模式
     */
    toggleFullscreen() {
        if (!document.fullscreenElement) {
            document.documentElement.requestFullscreen();
        } else {
            document.exitFullscreen();
        }
    }
    
    /**
     * 更新连接状态显示
     */
    updateConnectionStatus(status, type) {
        const statusElement = document.getElementById('connectionStatus');
        statusElement.textContent = `🔌 连接状态: ${status}`;
        statusElement.className = `status-item status-${type}`;
    }
    
    /**
     * 更新数据统计
     */
    updateDataStats() {
        this.stats.frameCount++;
        const now = Date.now();
        
        if (now - this.stats.lastTime >= 1000) {
            const fps = this.stats.frameCount;
            document.getElementById('dataStatus').textContent = `数据接收: ${fps} 帧/秒`;
            document.getElementById('pointCount').textContent = `点云数量: ${this.stats.pointCount}`;
            document.getElementById('redZoneCount').textContent = `近距离障碍物: ${this.stats.redZoneObstacles}`;
            document.getElementById('yellowZoneCount').textContent = `中近距离障碍物: ${this.stats.yellowZoneObstacles}`;
            
            this.stats.frameCount = 0;
            this.stats.lastTime = now;
        }
    }
    
    /**
     * 更新渲染帧率
     */
    updateRenderStats() {
        this.stats.renderFrameCount++;
        const now = Date.now();
        
        if (now - this.stats.renderLastTime >= 1000) {
            const fps = this.stats.renderFrameCount;
            document.getElementById('frameRate').textContent = `🎬 渲染帧率: ${fps} FPS`;
            
            this.stats.renderFrameCount = 0;
            this.stats.renderLastTime = now;
        }
    }
    
    /**
     * 显示加载界面
     */
    showLoading() {
        document.getElementById('loading').classList.remove('hidden');
    }
    
    /**
     * 隐藏加载界面
     */
    hideLoading() {
        document.getElementById('loading').classList.add('hidden');
    }
    
    /**
     * 显示错误信息
     */
    showError(message) {
        document.getElementById('errorMessage').textContent = message;
        document.getElementById('errorPanel').classList.remove('hidden');
        this.hideLoading();
    }
    
    /**
     * 隐藏错误信息
     */
    hideError() {
        document.getElementById('errorPanel').classList.add('hidden');
    }
    
    /**
     * 主渲染循环
     */
    animate() {
        requestAnimationFrame(() => this.animate());
        
        // 更新控制器
        this.controls.update();
        
        // 渲染场景
        this.renderer.render(this.scene, this.camera);
        
        // 更新渲染统计
        this.updateRenderStats();
    }
}

// 页面加载完成后初始化应用
window.addEventListener('load', () => {
    console.log('🎯 启动电力线点云可视化系统...');
    new PowerlineVisualization();
});