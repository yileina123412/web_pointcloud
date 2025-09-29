#!/usr/bin/env python
# -*- coding: utf-8 -*-

"""
PointCloud2到Float32MultiArray转换器 - 改进版
解决Web显示点云不全的问题
"""

import rospy
import numpy as np
from sensor_msgs.msg import PointCloud2
from std_msgs.msg import Float32MultiArray, MultiArrayDimension
import sensor_msgs.point_cloud2 as pc2

class PointCloudWebConverter:
    def __init__(self):
        rospy.init_node('pointcloud_web_converter', anonymous=True)
        
        # 参数配置 - 大幅增加限制
        self.max_points_powerline = rospy.get_param('~max_points_powerline', 500000)  # 电力线点云：5万点
        self.max_points_environment = rospy.get_param('~max_points_environment', 200000)  # 环境点云：2万点
        self.downsample_rate_powerline = rospy.get_param('~downsample_rate_powerline', 1)  # 电力线不降采样
        self.downsample_rate_environment = rospy.get_param('~downsample_rate_environment', 2)  # 环境点云适度降采样
        
        # 智能降采样参数
        self.voxel_size = rospy.get_param('~voxel_size', 0.05)  # 体素大小：5cm
        self.use_voxel_filter = rospy.get_param('~use_voxel_filter', True)  # 启用体素滤波
        
        # 订阅原始话题（请根据你的实际话题名修改）
        self.powerline_sub = rospy.Subscriber(
            '/republished_powerline',  # 修改为你的电力线话题
            PointCloud2, 
            self.powerline_callback
        )
        
        self.environment_sub = rospy.Subscriber(
            '/republished_env',  # 修改为你的环境点云话题
            PointCloud2, 
            self.environment_callback
        )
        
        # 发布Web优化的话题
        self.powerline_pub = rospy.Publisher('/powerline_cloud_web', Float32MultiArray, queue_size=1)
        self.environment_pub = rospy.Publisher('/environment_cloud_web', Float32MultiArray, queue_size=1)
        
        rospy.loginfo("PointCloud Web转换器已启动 - 改进版")
        rospy.loginfo("电力线最大点数: %d (降采样率: %d)", self.max_points_powerline, self.downsample_rate_powerline)
        rospy.loginfo("环境最大点数: %d (降采样率: %d)", self.max_points_environment, self.downsample_rate_environment)
        rospy.loginfo("体素滤波: %s (体素大小: %.3fm)", self.use_voxel_filter, self.voxel_size)
        rospy.loginfo("订阅话题: /republished_powerline, /republished_env")
        rospy.loginfo("发布话题: /powerline_cloud_web, /environment_cloud_web")
    
    def powerline_callback(self, msg):
        """处理电力线点云"""
        total_points = msg.width * msg.height
        rospy.logdebug("收到电力线点云: %d点", total_points)
        self.convert_and_publish(msg, self.powerline_pub, "电力线", 
                               self.max_points_powerline, self.downsample_rate_powerline)
    
    def environment_callback(self, msg):
        """处理环境点云"""
        total_points = msg.width * msg.height
        rospy.logdebug("收到环境点云: %d点", total_points)
        self.convert_and_publish(msg, self.environment_pub, "环境", 
                               self.max_points_environment, self.downsample_rate_environment)
    
    def voxel_downsample(self, points_array, voxel_size):
        """体素降采样 - 保持点云特征的同时减少点数"""
        if len(points_array) == 0:
            return points_array
            
        try:
            # 转换为numpy数组
            points = np.array(points_array).reshape(-1, 3)
            
            # 计算体素索引
            voxel_indices = np.floor(points / voxel_size).astype(int)
            
            # 使用字典去重，保留每个体素中的第一个点
            voxel_dict = {}
            for i, voxel_idx in enumerate(voxel_indices):
                key = tuple(voxel_idx)
                if key not in voxel_dict:
                    voxel_dict[key] = points[i]
            
            # 转换回列表格式
            downsampled_points = []
            for point in voxel_dict.values():
                downsampled_points.extend([float(point[0]), float(point[1]), float(point[2])])
            
            rospy.logdebug("体素降采样: %d -> %d 点", len(points), len(downsampled_points) // 3)
            return downsampled_points
            
        except Exception as e:
            rospy.logwarn("体素降采样失败，使用原始数据: %s", str(e))
            return points_array
    
    def convert_and_publish(self, cloud_msg, publisher, cloud_type, max_points, downsample_rate):
        """转换PointCloud2为Float32MultiArray并发布"""
        try:
            # 提取XYZ点
            points = []
            point_count = 0
            total_input_points = 0
            
            for point in pc2.read_points(cloud_msg, field_names=("x", "y", "z"), skip_nans=True):
                total_input_points += 1
                
                # 应用降采样
                if point_count % downsample_rate == 0:
                    x, y, z = point
                    if np.isfinite(x) and np.isfinite(y) and np.isfinite(z):



                        converted_x = -float(y)  # 不转换
                        converted_y = float(z)  # 不转换  
                        converted_z = -float(x)  # 不转换
                        points.extend([converted_x, converted_y, converted_z])
                        point_count += 1
                        
                        # 检查是否达到最大点数（在体素滤波之前）
                        if point_count >= max_points * 2:  # 留出体素滤波的余量
                            break
                else:
                    point_count += 1
            
            if not points:
                rospy.logwarn("%s点云为空", cloud_type)
                return
            
            # 应用体素滤波（如果启用且点数过多）
            if self.use_voxel_filter and len(points) // 3 > max_points:
                rospy.logdebug("应用体素滤波: %d点", len(points) // 3)
                points = self.voxel_downsample(points, self.voxel_size)
            
            # 最终点数限制
            if len(points) // 3 > max_points:
                rospy.logdebug("最终截断: %d -> %d 点", len(points) // 3, max_points)
                points = points[:max_points * 3]
            
            # 创建Float32MultiArray消息
            msg = Float32MultiArray()
            
            # 设置布局信息
            dim1 = MultiArrayDimension()
            dim1.label = "points"
            dim1.size = len(points) // 3
            dim1.stride = len(points)
            
            dim2 = MultiArrayDimension()
            dim2.label = "coordinates"
            dim2.size = 3
            dim2.stride = 3
            
            msg.layout.dim = [dim1, dim2]
            msg.layout.data_offset = 0
            msg.data = points
            
            # 发布消息
            publisher.publish(msg)
            
            rospy.loginfo("发布%s点云: 输入%d点 -> 输出%d点 (降采样率:%d)", 
                         cloud_type, total_input_points, len(points) // 3, downsample_rate)
            
        except Exception as e:
            rospy.logerr("转换%s点云失败: %s", cloud_type, str(e))
            import traceback
            traceback.print_exc()
    
    def run(self):
        """运行转换器"""
        rospy.loginfo("转换器运行中...")
        rospy.spin()

if __name__ == '__main__':
    try:
        converter = PointCloudWebConverter()
        converter.run()
    except rospy.ROSInterruptException:
        rospy.loginfo("转换器已停止")
    except Exception as e:
        rospy.logerr("转换器启动失败: %s", str(e))